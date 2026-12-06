#!/bin/bash
# Liga o robô do Espelhar grupos (Nossos Achadinhos) como serviço do Mac:
# sobe sozinho quando você entra no Mac, religa se cair e não deixa o Mac dormir (na tomada).
#   ./servico.command            instala (ou reinstala) e liga
#   ./servico.command desligar   tira o serviço (o espelho para; a sessão do chip continua guardada)
#   ./servico.command status     mostra se está rodando e as últimas linhas do log
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.homebrew/bin:$PATH"
LABEL="com.nossoprojeto3d.achadinhos-espelho"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
DIR="$(pwd)"
RAIZ="$(cd .. && pwd)"
PASTA="$HOME/Library/Application Support/Nossos Achadinhos Espelho"
LOG="$PASTA/espelho.log"
DOMAIN="gui/$(id -u)"

case "${1:-ligar}" in
  desligar)
    launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null
    rm -f "$PLIST"
    echo "Espelho desligado. Pra ligar de novo: ./servico.command"
    ;;
  status)
    if launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; then
      echo "Serviço instalado. $(launchctl print "$DOMAIN/$LABEL" | grep -m1 'state =' | xargs)"
      echo "Log: $LOG"
      tail -n 15 "$LOG" 2>/dev/null
    else
      echo "Serviço não instalado."
    fi
    ;;
  ligar)
    NODE="$(command -v node)"
    if [ -z "$NODE" ]; then echo "Não achei o Node.js. Instale com 'brew install node'."; exit 1; fi
    if [ ! -d "$RAIZ/node_modules/baileys" ]; then
      echo "Instalando as dependências do robô…"
      (cd "$RAIZ" && npm install --omit=dev) || { echo "O npm install falhou."; exit 1; }
    fi
    mkdir -p "$PASTA" "$HOME/Library/LaunchAgents"
    cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/bin/caffeinate</string><string>-is</string>
    <string>$NODE</string><string>$DIR/robo.mjs</string>
  </array>
  <key>WorkingDirectory</key><string>$RAIZ</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string></dict>
</dict>
</plist>
PLIST
    launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null
    # o bootout termina depois de voltar: ligar logo em seguida dá "Bootstrap failed: 5: Input/output error"
    for i in $(seq 1 20); do launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1 || break; sleep 0.5; done
    ok=""
    for i in 1 2 3 4 5; do
      if launchctl bootstrap "$DOMAIN" "$PLIST" 2>/dev/null; then ok=1; break; fi
      sleep 2
    done
    if [ -z "$ok" ]; then echo "Não consegui ligar o serviço (launchctl bootstrap falhou 5 vezes)."; exit 1; fi
    echo "Espelho ligado como serviço. Liga sozinho quando você entra no Mac e religa se cair."
    echo "Conecte o chip pela tela Espelhar do app (engrenagem › Conectar número).   Log: $LOG"
    ;;
  *) echo "Uso: ./servico.command [ligar|desligar|status]"; exit 1 ;;
esac
