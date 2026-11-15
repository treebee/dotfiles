-- Use ALT as the main modifier instead of SUPER.
--
-- Omarchy's defaults hardcode SUPER in their bindings, and Hyprland has no
-- main-modifier setting, so rewrite each chord before it goes live:
--
--   SUPER + T        -> ALT + T
--   SUPER + ALT + F  -> ALT + SUPER + F    (written as-is: it already holds ALT)
--   SUPER + TAB      -> ALT + SUPER + TAB  (when ALT + TAB already means
--                                           something else, such as cycling
--                                           windows)
--
-- Everything that does not need translation is registered right away, exactly
-- as written: chords without SUPER, and chords that already hold ALT (which is
-- already the main modifier, just with SUPER alongside). Plain SUPER chords
-- wait for flush() at the end of hyprland.lua, because whether the translated
-- chord is still free depends on bindings from other config files. When even
-- ALT + SUPER is taken (an existing ALT + SUPER binding), the chord stays on
-- SUPER as written; it is dropped only when that one is taken too.

local MODIFIER = { ALT = true, CAPS = true, CTRL = true, MOD2 = true, MOD3 = true, MOD5 = true, SHIFT = true, SUPER = true }
local ORDER = { ALT = 1, SUPER = 2, CTRL = 3, SHIFT = 4, CAPS = 5, MOD2 = 6, MOD3 = 7, MOD5 = 8 }

local native_bind, native_unbind = hl.bind, hl.unbind

local taken = {}
local pending = {}
local loading = true

local function parse(keys)
  local modifiers, key = {}, ""
  for word in tostring(keys):gmatch("[^+]+") do
    local part = word:match("^%s*(.-)%s*$")
    local upper = part:upper()
    if MODIFIER[upper] then
      modifiers[#modifiers + 1] = upper
    elseif part ~= "" then
      key = part
    end
  end

  return modifiers, key
end

local function has(modifiers, wanted)
  for _, modifier in ipairs(modifiers) do
    if modifier == wanted then
      return true
    end
  end

  return false
end

local function signature(modifiers, key)
  local sorted = {}
  for index, modifier in ipairs(modifiers) do
    sorted[index] = modifier
  end
  table.sort(sorted)

  return table.concat(sorted, "+") .. "|" .. key:upper()
end

local function format(modifiers, key)
  local sorted = {}
  for index, modifier in ipairs(modifiers) do
    sorted[index] = modifier
  end
  table.sort(sorted, function(a, b)
    return (ORDER[a] or 99) < (ORDER[b] or 99)
  end)

  local parts = {}
  for index, modifier in ipairs(sorted) do
    parts[index] = modifier
  end
  parts[#parts + 1] = key

  return table.concat(parts, " + ")
end

-- SUPER becomes ALT; an ALT that is already part of the chord takes SUPER's
-- place, so SUPER + ALT + F becomes ALT + SUPER + F instead of colliding with
-- the translated SUPER + F.
local function translated(modifiers)
  local result = {}
  for index, modifier in ipairs(modifiers) do
    if modifier == "SUPER" then
      result[index] = "ALT"
    elseif modifier == "ALT" then
      result[index] = "SUPER"
    else
      result[index] = modifier
    end
  end

  return result
end

local function settle(entry)
  local modifiers = translated(entry.modifiers)
  local chord = signature(modifiers, entry.key)

  if taken[chord] then
    -- The translated chord is used by another binding (ALT + TAB, ALT + PRINT,
    -- the ALT + SUPER chords, ...): leave that one alone and add SUPER.
    modifiers[#modifiers + 1] = "SUPER"
    chord = signature(modifiers, entry.key)
  end

  if taken[chord] then
    -- Adding SUPER was not enough either, so keep the chord as written.
    modifiers, chord = entry.modifiers, entry.chord
  end

  if taken[chord] then
    print("mainmod.lua: no free chord for " .. entry.keys .. ", dropping the binding")
    return
  end

  taken[chord] = true

  return native_bind(format(modifiers, entry.key), entry.dispatcher, entry.options)
end

function hl.bind(keys, dispatcher, options)
  local modifiers, key = parse(keys)
  local chord = signature(modifiers, key)

  if not has(modifiers, "SUPER") or has(modifiers, "ALT") then
    taken[chord] = true

    return native_bind(keys, dispatcher, options)
  end

  -- Registering now would put the chord on SUPER first and make the translation
  -- fight its own bind for the free chord, so plain SUPER chords wait for
  -- flush().
  local entry = { keys = keys, chord = chord, modifiers = modifiers, key = key, dispatcher = dispatcher, options = options }
  if loading then
    pending[#pending + 1] = entry
    return
  end

  return settle(entry)
end

function hl.unbind(keys)
  local modifiers, key = parse(keys)
  local chord = signature(modifiers, key)

  for index = #pending, 1, -1 do
    if pending[index].chord == chord then
      table.remove(pending, index)
      return
    end
  end

  native_unbind(keys)
  taken[chord] = nil
end

local function flush()
  loading = false

  for _, entry in ipairs(pending) do
    settle(entry)
  end

  pending = {}
end

return { flush = flush }
