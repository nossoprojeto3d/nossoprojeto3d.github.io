#!/bin/zsh
# Exclusão completa do bolão (página, servidor, banco, fotos, cópias e senhas). Só o Junior roda, depois do sorteio.
#   ./bolao/apagar-tudo.command ensaio   salva a cópia no Mac e mostra o que seria apagado, sem apagar nada
#   ./bolao/apagar-tudo.command          apaga de verdade (pede para digitar APAGAR TUDO)
# Se parar no meio, rode de novo: o que já foi apagado é pulado.
eu=${0:A} # dentro da função, $0 vira o nome dela
principal() {
  local repo=${REPO:-$HOME/Claude/nossoprojeto3d.github.io} copia=${COPIA:-$HOME/Documents/Bolao-da-Virada-2026} site=https://bolao.auto-insta.workers.dev kv=7d91ebf3d34343178a58076c82076803
  local ensaio=$([[ $1 == ensaio ]] && echo 1) falhas=0
  export CLOUDFLARE_ACCOUNT_ID=2f0d4ffc032753fd4c4c951f4516020c
  cd $repo || return 1
  para() { print -P "\n%F{red}Parei: $1%f\nNada foi apagado."; return 1; }
  if [[ -z $ensaio && $(date +%s) -lt ${LIBERA:-1798812000} ]]; then para "o sorteio é em 1º/1/2027 às 11h. Antes disso só dá para rodar o ensaio."; return 1; fi
  [[ $(git branch --show-current) == main ]] || { para "o repositório não está na main."; return 1; }
  git diff --quiet HEAD -- CLAUDE.md || { para "o CLAUDE.md tem mudanças sem commit."; return 1; }

  if [[ -f $copia/completa ]]; then echo "Cópia já salva em $copia"
  else
    echo "1. Salvando uma cópia no Mac..."
    mkdir -p $copia/comprovantes && chmod 700 $copia
    [[ $eu == $copia/* ]] || cp $eu $copia/apagar-tudo.command || { para "não consegui copiar o roteiro."; return 1; }
    (cd bolao/worker && npx wrangler d1 export bolao --remote -y --output $copia/banco.sql >/dev/null 2>&1) && [[ -s $copia/banco.sql ]] || { para "não consegui copiar o banco."; return 1; }
    (cd bolao/worker && npx wrangler d1 execute bolao --remote --json --command "select 'jogo' tipo, nome, numeros, pago, registrado from jogos union all select 'foto', id, '', 0, 0 from comprovantes" 2>/dev/null) > $copia/lista.json || { para "não consegui ler os jogos."; return 1; }
    python3 - $copia $site <<'P' || { para "a cópia não ficou completa."; return 1; }
import json,sys,urllib.request
pasta,site=sys.argv[1:]
l=json.load(open(pasta+'/lista.json'))[0]['results']
jogos=[j for j in l if j['tipo']=='jogo']; fotos=[j['nome'] for j in l if j['tipo']=='foto']
with open(pasta+'/jogos.txt','w') as f:
    for j in jogos: f.write(' '.join('%02d'%n for n in json.loads(j['numeros']))+' - '+j['nome']+(' (pago' if j['pago'] else ' (não pago')+(', registrado' if j['registrado'] else '')+')\n')
for i,x in enumerate(fotos,1):
    r=urllib.request.Request(site+'/api/foto/'+x,headers={'User-Agent':'bolao'})
    d=urllib.request.urlopen(r,timeout=60).read()
    assert d[:2]==b'\xff\xd8'
    open(f'{pasta}/comprovantes/{i:02}.jpg','wb').write(d)
print(f'   {len(jogos)} jogos e {len(fotos)} comprovantes salvos em {pasta}')
P
    [[ -z $ensaio ]] && touch $copia/completa
  fi

  echo "\nVai apagar para sempre:\n  - a página nossoprojeto3d.com.br/bolao\n  - o servidor, o banco com todos os jogos e nomes, os comprovantes e as cópias automáticas\n  - os arquivos do sistema neste repositório e a senha guardada no Mac\nFica só a cópia em $copia"
  if [[ -n $ensaio ]]; then echo "\nEnsaio: nada foi apagado."; return 0; fi
  echo "\nAntes, confira: resultado visto, prêmio resolvido e bilhetes guardados."
  local r; read "r?Digite APAGAR TUDO para continuar: "
  [[ $r == "APAGAR TUDO" ]] || { para "você não confirmou."; return 1; }

  tem() { print -r -- "$1" | grep -q "$2"; }
  falhou() { print -P "%F{red}   falhou: $1%f"; falhas=$((falhas+1)); }
  echo "\n2. Página e arquivos"
  if [[ -d public/bolao || -n $(git ls-files bolao) ]]; then
    git rm -rqf public/bolao bolao && python3 -c "
import re;s=open('CLAUDE.md').read();open('CLAUDE.md','w').write(re.sub(r'\n*## Bolão da Virada.*?(?=\n## |\Z)','\n',s,flags=re.S))" &&
    git commit -qm "Remover o Bolão da Virada" -- CLAUDE.md public/bolao bolao
  fi
  git push -q origin main || falhou "enviar para o GitHub"
  rm -rf $repo/bolao $repo/public/bolao
  cd $HOME
  echo "3. Servidor"; local w=$(curl -s -o /dev/null -w '%{http_code}' $site/api/bolao)
  [[ $w == 200 ]] && { npx wrangler delete bolao -y >/dev/null 2>&1 || falhou "apagar o servidor"; }
  echo "4. Banco"; local l
  l=$(npx wrangler d1 list --json 2>/dev/null) || falhou "ler os bancos"
  tem "$l" '"name": *"bolao"' && { npx wrangler d1 delete bolao -y >/dev/null 2>&1 || falhou "apagar o banco"; }
  echo "5. Comprovantes e cópias automáticas"
  l=$(npx wrangler kv namespace list 2>/dev/null) || falhou "ler os espaços de fotos"
  tem "$l" $kv && { npx wrangler kv namespace delete --namespace-id $kv -y >/dev/null 2>&1 || falhou "apagar as fotos"; }
  echo "6. Senha guardada no Mac"; rm -rf $HOME/.config/bolao

  echo "7. Conferindo"
  l=$(npx wrangler d1 list --json 2>/dev/null) && ! tem "$l" '"name": *"bolao"' || falhou "o banco ainda aparece"
  l=$(npx wrangler kv namespace list 2>/dev/null) && ! tem "$l" $kv || falhou "as fotos ainda aparecem"
  [[ $(curl -s -o /dev/null -w '%{http_code}' $site/api/bolao) == 200 ]] && falhou "o servidor ainda responde (pode levar 1 minuto)"
  if (( falhas )); then print -P "\n%F{red}Terminou com $falhas falha(s). Rode de novo pela cópia: zsh $copia/apagar-tudo.command%f"; return 1; fi
  echo "\nTudo apagado. A página sai do ar em uns 2 minutos.\nQuando não precisar mais da cópia, apague a pasta $copia"
}
principal "$@"
