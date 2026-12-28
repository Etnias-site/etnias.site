#!/usr/bin/env bash
# UTAC 063, TEMPORÁRIO: corre o texto do passo «Gravação UTAC 063» do medir-vps.yml com o site e o Docker a sério, um banco inventado
# e um ssh falso que executa aqui mesmo. Só no CI: para e recria o container casa-opy-opy-1. Sai com o reparo-d72.js no fecho.
set -euo pipefail
[ "${GITHUB_ACTIONS:-}" = true ] && [ -z "$(docker ps -aq)" ] || { echo 'só numa máquina descartável, sem containers'; exit 9; }
C=casa-opy-opy-1 V=casa-opy_opy-data W=.github/workflows/medir-vps.yml T="$(mktemp -d)" LEITURA='/api/community?view=auth_branding' falhas=0
ok() { if eval "$1"; then echo "ok      $2"; else echo "FALHOU  $2"; falhas=$((falhas + 1)); fi; }
le() { docker exec "$C" wget -q -T 8 -O /dev/null "http://127.0.0.1:8101$1" 2>/dev/null; }
espera() { for _ in $(seq 60); do if le "$LEITURA"; then return 0; fi; sleep 1; done; return 1; }
arranque() { docker inspect -f '{{.State.StartedAt}}' "$C"; }
copias() { sudo find /var/backups/casa-opy -name 'opy-20*-reparo-*.tgz.enc' -perm 600 | wc -l; }
sobras() { sudo find /var/backups -maxdepth 1 -name 'casa-opy-reparo.*' | wc -l; }
no_site() { docker exec -i "$C" node --no-warnings -; } # corre o script do stdin ao lado do site

mkdir -p preview/dist/public/entrar "$T/bin"; echo ok > preview/dist/public/entrar/index.html
docker build -q -t casa-opy:local -f deploy/opy/Dockerfile . > /dev/null
docker run --rm -i -v "$V:/data" casa-opy:local node - <<'JS'
const fs = require('node:fs'), u = n => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`, leg = '/legado/x.jpg';
for (const n of [101, 105]) { fs.writeFileSync(`/data/media-${u(n)}.bin`, 'b'); fs.writeFileSync(`/data/media-${u(n)}.type`, 'image/jpeg'); }
const A = (n, e) => ({ id: u(n), username: 'nome' + n, name: 'NOME' + n, sessions: [], ...e }), P = (id, e) => ({ id, authorId: u(1), author: 'NOME1', text: id, comments: [], reactions: {}, ...e });
fs.writeFileSync('/data/community.json', JSON.stringify({ version: 2, messages: [], dms: [], chatGroups: [], friends: {}, follows: {},
  accounts: [A(1, { avatarUrl: leg, avatarId: u(101) }), A(2, { coverUrl: leg, coverId: u(101) }), A(3, {})],
  posts: [P('p1'), P('r1', { repostOf: { id: 'sumiu', author: 'NOME2', text: 'NOTA', createdAt: 7, media: { id: u(105) } } })] }));
JS
docker run -d --name "$C" --restart unless-stopped --read-only --tmpfs /tmp:size=64m --cap-drop ALL --security-opt no-new-privileges:true \
  -e OPY_SESSION_SECRET="$(openssl rand -hex 32)" -e OPY_STORAGE_ENGINE=sqlite -v "$V:/data" casa-opy:local > /dev/null
espera
sudo mkdir -p /root/.casa-opy /var/backups/casa-opy; openssl rand -hex 32 | sudo tee /root/.casa-opy/backup.key > /dev/null
cat > "$T/bin/ssh" <<'SSH'
#!/usr/bin/env bash
if [ "${REDE:-}" = recusa ]; then echo 'ssh: connect to host vps-secreta port 22: Connection refused' >&2; exit 255; fi
if [ "${REDE:-}" = cai ] && [ "${@: -1}" != true ]; then sudo timeout 5 bash -c "${@: -1}"; exit 255; fi
[ "${@: -1}" = true ] || printf 's1: conta-secreta\nerro em vps-secreta\n' >&2 # nada disto pode chegar ao log
exec sudo bash -c "${@: -1}"
SSH
chmod +x "$T/bin/ssh"
awk '/^      - name: Gravação UTAC 063/{p=1} r&&/^      - name:/{exit} r{sub(/^          /,"");print} p&&/^        run: \|/{r=1}' "$W" > "$T/passo.sh"
SHA="$(sed -n 's/^          SCRIPT_SHA256: //p' "$W")"
corre() { rc=0; env RUNNER_TEMP="$T" DEPLOY_SSH_HOST=vps-secreta DEPLOY_SSH_USER=conta-secreta SCRIPT_SHA256="$SHA" PATH="$T/bin:$PATH" "${@:2}" bash -e "$1" > "$T/s" 2>&1 || rc=$?; echo "--- rc=$rc: $(xargs < "$T/s")"; }
diz() { grep -q -- "$1" "$T/s"; }

antes="$(arranque)"
corre "$T/passo.sh" REDE=recusa
ok '[ $rc != 0 ] && diz "o SSH não ligou (rc=255)" && ! diz "gravação não chegou" && ! diz secreta && [ "$(arranque)" = "$antes" ]' 'SSH que não liga: di-lo, sem mostrar o servidor, e o site não para'
sudo flock /run/gate-deploy.lock sleep 6 & sleep 1; corre "$T/passo.sh"; wait
ok '[ $rc != 0 ] && diz "^PARADO: 13$" && ! diz "não vi o site" && [ "$(arranque)" = "$antes" ]' 'publicação a decorrer: recusa sem parar o site'
sudo mv /root/.casa-opy/backup.key /root/.casa-opy/fora; corre "$T/passo.sh"; sudo mv /root/.casa-opy/fora /root/.casa-opy/backup.key
ok '[ $rc != 0 ] && diz "^PARADO: 13$" && [ "$(arranque)" = "$antes" ]' 'sem a chave da cópia: recusa sem parar o site'
sed 's/MAX_CONTAS=28/MAX_CONTAS=1/' "$T/passo.sh" > "$T/limite.sh"; corre "$T/limite.sh"
ok '[ $rc != 0 ] && diz "^PARADO: 8$" && diz "^== NOAR$" && [ "$(copias)$(sobras)" = 00 ] && [ "$(arranque)" != "$antes" ]' 'acima do limite: não grava e religa o site'

corre "$T/passo.sh"
ok '[ $rc = 0 ] && [ "$(grep -v "^t1: [0-9]*$" "$T/s" | xargs)" = "== GRAVACAO s1: 1 s2: 1 s3: 2 s4: 0 s5: 1 s6: 1 s7: 0 == COPIA g1: 3 g2: 1 g3: 0 == FIM == NOAR c1: 1 [2 linha(s) omitida(s)]" ]' 'gravação: só os números esperados'
no_site > "$T/dados" <<'JS'
const { DatabaseSync } = require('node:sqlite'), db = new DatabaseSync('/data/community.sqlite', { readOnly: true });
const l = c => db.prepare('SELECT json FROM list_items WHERE collection = ? ORDER BY pos').all(c).map(x => JSON.parse(x.json)), a = l('accounts'), r = l('posts').find(p => p.id === 'r1').repostOf;
console.log(a.length, a.filter(x => x.avatarUrl || x.coverUrl).length, a.filter(x => x.avatarId || x.coverId).length, r.removed, JSON.stringify(r).includes('NOTA'), require('node:fs').readdirSync('/data').filter(f => f.startsWith('media-')).length);
JS
ok '[ "$(cat "$T/dados")" = "3 0 2 true false 2" ] && le "$LEITURA"' 'os dados ficaram certos e o site lê o banco'
sudo sh -c 'cat /var/backups/casa-opy/opy-20*-reparo-*.tgz.enc' | sudo openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass file:/root/.casa-opy/backup.key | tar xz -C "$T"
ok '[ "$(copias)$(sobras)" = 10 ] && grep -aq NOTA "$T/copia/community-antes-do-reparo.sqlite" && [ "$(ls "$T/copia" | grep -c "^media-")" = 2 ]' 'uma cópia cifrada, com o estado de antes e o arquivo retirado; a pasta em claro saiu'

sed 's/^timeout -k 5 120 docker run/sleep 12; &/' "$T/passo.sh" > "$T/lento.sh" # assim o corte, aos 5 s, apanha sempre o site parado
antes="$(arranque)"; corre "$T/lento.sh" REDE=cai; meio="$(docker inspect -f '{{.State.Running}}' "$C") $(arranque)"
while sudo pgrep -f '^bash /var/backups/casa-opy-reparo' > /dev/null; do sleep 1; done
ok '[ $rc != 0 ] && diz "a ligação caiu a meio" && [ "$meio" = "false $antes" ] && [ "$(arranque)" != "$antes" ] && le "$LEITURA" && [ "$(copias)$(sobras)" = 20 ]' 'ligação que cai: avisa, e o passo acaba sozinho com o site no ar'

sed 's/-k 5 120 docker run/-k 1 3 docker run/; s#< "$P/reparo.js"#<<< "setInterval(() => {}, 1000)"#' "$T/passo.sh" > "$T/pendura.sh"; corre "$T/pendura.sh"
ok '[ $rc != 0 ] && diz "^== NOAR$" && ! diz "^== FIM$" && [ -z "$(docker ps -aqf name=reparo-063)" ] && le "$LEITURA"' 'reparo que não acaba: sai ao fim do limite e o site volta'

echo "const { DatabaseSync } = require('node:sqlite'), db = new DatabaseSync('/data/community.sqlite'); process.on('SIGTERM', () => {}); db.exec('PRAGMA locking_mode = EXCLUSIVE; BEGIN EXCLUSIVE; ROLLBACK;'); setTimeout(() => db.close(), 12000);" > "$T/ocupa.js"
sed "s/-k 5 120 docker run/-k 1 3 docker run/; s/--name reparo-063/--name ocupado/; s#< \"\$P/reparo.js\"#< $T/ocupa.js#" "$T/passo.sh" > "$T/ocupado.sh"; corre "$T/ocupado.sh"
ok '[ $rc != 0 ] && [ "$(sed -n "s/^t1: //p" "$T/s")" -ge 12 ] && diz "^== NOAR$" && le "$LEITURA"' 'banco ocupado 12 s enquanto o site arranca: o passo insiste até ele o ler'

echo "const { DatabaseSync } = require('node:sqlite'); new DatabaseSync('/data/community.sqlite').exec(\"INSERT INTO kv_root VALUES ('ensaio', '{')\");" | no_site
sed 's/seq 90/seq 5/' "$T/passo.sh" > "$T/ilegivel.sh"; corre "$T/ilegivel.sh"
ok '[ $rc != 0 ] && diz "^== FIM$" && ! diz "^== NOAR$" && diz "não vi o site voltar a ler o banco" && le /api/health' 'banco que o site não lê: reprova, embora o /api/health responda'
echo "$([ $falhas = 0 ] && echo 'TUDO OK' || echo "$falhas FALHA(S)")"; exit $((falhas != 0))
