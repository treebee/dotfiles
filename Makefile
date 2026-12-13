install: install-zsh install-vim install-git install-xfiles install-tmux \
  		 install-hg install-fontconfig install-dunst install-i3 install-nvim \
		 install-aerospace install-wezterm install-herdr install-pi

ensure-local-bin:
	mkdir -p ~/.local/bin

bootstrap-system:
	bootstrap/system

bootstrap-elixir:
	bootstrap/elixir

bootstrap-rust:
	bootstrap/rust

bootstrap-zig:
	bootstrap/zig

bootstrap-wezterm:
	bootstrap/wezterm

bootstrap-ghostty:
	bootstrap/ghostty

bootstrap-homebrew:
	bootstrap/homebrew

install-zsh:
	rm -rf ~/.zshrc ~/.zshalias
	ln -s `pwd`/zsh/zshrc ~/.zshrc
	ln -s `pwd`/zsh/zshalias ~/.zshalias

install-git:
	ln -s `pwd`/gitconfig ~/.gitconfig

install-vim:
	rm -rf ~/.vimrc ~/.vim
	ln -s `pwd`/vim ~/.vim
	ln -s `pwd`/vim/vimrc ~/.vimrc

install-nvim: nvim-config
	bootstrap/nvim

nvim-config:
	rm -rf ~/.config/nvim
	ln -s `pwd`/nvim ~/.config/nvim

install-xfiles:
	rm -rf ~/.xbindkeysrc ~/.xinitrc ~/.xmodmaprc ~/.Xdefaults ~/.urxvt
	ln -s `pwd`/xbindkeysrc ~/.xbindkeysrc
	ln -s `pwd`/xmodmaprc ~/.xmodmaprc
	ln -s `pwd`/Xdefaults ~/.Xdefaults
	ln -s `pwd`/xinitrc ~/.xinitrc
	ln -s `pwd`/urxvt ~/.urxvt

install-hg:
	rm -rf ~/.hgrc
	ln -s `pwd`/hgrc ~/.hgrc

install-fontconfig:
	rm -rf ~/.config/fontconfig
	ln -s `pwd`/fontconfig ~/.config/fontconfig

install-aerospace:
	rm -rf ~/.aerospace.toml
	ln -s `pwd`/aerospace.toml ~/.aerospace.toml

install-i3:
	rm -rf ~/.i3
	ln -s `pwd`/i3 ~/.i3

.PHONY: bootstrap-sway install-sway install-waybar
bootstrap-sway:
	sudo apt install $(SWAY_APT_FLAGS) sway swaybg swayidle swaylock waybar wofi sway-notification-center \
		rofi papirus-icon-theme \
		network-manager network-manager-gnome blueman brightnessctl btop pavucontrol \
		pulseaudio-utils playerctl grim slurp libnotify-bin cliphist wl-clipboard \
		python3 fontconfig curl xz-utils
	bootstrap/fonts

install-sway: install-waybar
	mkdir -p ~/.config/xkb/symbols
	test "$(CURDIR)/xkb/symbols/us-prog" -ef ~/.config/xkb/symbols/us-prog || \
		ln -sT "$(CURDIR)/xkb/symbols/us-prog" ~/.config/xkb/symbols/us-prog
	ln -sfnT "$(CURDIR)/sway" ~/.config/sway
	ln -sfnT "$(CURDIR)/swaync" ~/.config/swaync
	ln -sfnT "$(CURDIR)/wofi" ~/.config/wofi

install-dunst:
	rm -rf ~/.config/dunst
	ln -s `pwd`/dunst ~/.config/dunst

install-alacritty:
	rm -rf ~/.config/alacritty.yml ~/.config/alacritty.toml
	ln -s `pwd`/alacritty.toml ~/.config/alacritty.toml

install-ghostty:
	rm -rf ~/.config/ghostty
	ln -s `pwd`/ghostty ~/.config/ghostty

install-wezterm:
	rm -rf ~/.wezterm.lua
	rm -f ~/.config/wezterm
	ln -s `pwd`/wezterm.lua ~/.wezterm.lua
	ln -s `pwd`/wezterm ~/.config/wezterm

install-tmux: ensure-local-bin
	rm -rf ~/.tmux.conf
	ln -s `pwd`/tmux/tmux.conf ~/.tmux.conf
	git clone https://github.com/tmux-plugins/tpm ~/.tmux/plugins/tpm || bash -c "pushd ~/.tmux/plugins/tpm && git pull && popd"
	rm -rf ~/.local/bin/tmux-sessionizer
	ln -s `pwd`/tmux/tmux-sessionizer ~/.local/bin/tmux-sessionizer
	rm -rf ~/.local/bin/tmux-switch
	ln -s `pwd`/tmux/tmux-switch ~/.local/bin/tmux-switch

install-herdr: ensure-local-bin
	mkdir -p ~/.config/herdr
	rm -rf ~/.config/herdr/config.toml
	ln -s `pwd`/herdr/config.toml ~/.config/herdr/config.toml
	rm -rf ~/.local/bin/herdr-sessionizer
	ln -s `pwd`/herdr/herdr-sessionizer ~/.local/bin/herdr-sessionizer
	rm -rf ~/.local/bin/herdr-switch
	ln -s `pwd`/herdr/herdr-switch ~/.local/bin/herdr-switch

install-mac-kblayouts:
	cp -rf mac/layouts/* ~/Library/Keyboard\ Layouts/.

install-xkb:
	sudo cp xkb/symbols/us-prog /usr/share/X11/xkb/symbols/.
	rm -f ~/.config/xkb
	ln -s `pwd`/xkb ~/.config/xkb

install-waybar:
	mkdir -p ~/.config ~/bin
	ln -sfnT "$(CURDIR)/waybar" ~/.config/waybar
	ln -sfnT "$(CURDIR)/waybar/modules/todos.py" ~/bin/todos.py

install-hypr:
	rm -rf ~/.config/hypr
	ln -s `pwd`/hypr ~/.config/hypr

.PHONY: install-pi
install-pi:
	@if test -L "$(HOME)/.pi/agent"; then \
		echo "Migrate ~/.pi/agent from a symlink to a real directory first." >&2; exit 1; \
	fi
	cd pi/agent/extensions/gondolin && npm ci --ignore-scripts --omit=optional
	# Children must not reload host code from a checkout writable by the parent VM.
	@set -e; runtime="$(HOME)/.pi/agent/herdr-mcp"; \
		test ! -L "$$runtime" || { echo "Refusing symlink: $$runtime" >&2; exit 1; }; \
		install -d -m 700 "$$runtime"; \
		cd pi/agent/extensions/gondolin; \
		install -m 644 herdr-mcp.mjs herdr-worker.ts index.ts package.json package-lock.json "$$runtime/"; \
		cd "$$runtime" && npm ci --ignore-scripts --omit=optional
	@set -e; for entry in extensions keybindings.json mcp.json settings.json skills themes; do \
		src="$(CURDIR)/pi/agent/$$entry"; dst="$(HOME)/.pi/agent/$$entry"; \
		test "$$(readlink "$$dst")" = "$$src" || test "$$src" -ef "$$dst" || ln -sT "$$src" "$$dst"; \
	done

install-agent-wrapper: ensure-local-bin
	rm -f ~/.local/bin/bwrap_agent
	ln -s `pwd`/bin/bwrap_agent.py ~/.local/bin/bwrap_agent
