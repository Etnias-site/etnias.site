# UTAC 063 — SEG-5: fecho

**Estado: FECHADO em 28/12/2026.** No fecho, produção em `5bc6fb55` desde 28/12, 13h57 (run 52341185819), e `main` em `1982bf42`, que só
difere desse commit em ficheiros que não são publicados. O #190, que entrou a seguir, não é deste UTAC. Horas locais.

O UTAC corrigiu os 8 pontos do Sprint 1 e os que apareceram no caminho, um tema por PR. Inclui o UTAC 066 (#188 e o ajuste de dados).

## 1. PRs integrados

| PR | Tema | Merge | No ar |
|---|---|---|---|
| #159 | Envio e conferência de códigos por e-mail e WhatsApp | `a8cbc5a9` | 27/12, 17h19 |
| #160 | Código de confirmação de contato | `a287deb4` | 27/12, 23h31 |
| #162 | Entrada com Google em conta que já existe | `2e6cfe8a` | 27/12, 23h31 |
| #163 | Repost de publicação que já não aparece | `fadda6d6` | 27/12, 23h31 |
| #165 | Troca da foto de perfil e da capa | `9ddbba4b` | 27/12, 23h31 |
| #170 | Convites de grupo e solicitações de conversa | `e2dcd3ba` | 28/12, 01h35 |
| #172 | Testes no navegador em cada PR | `17058d9a` | 28/12, 01h35 |
| #173 | Mensagens escritas sem internet | `7d1b8b79` | 28/12, 01h35 |
| #179 | Capas, fotos e imagens de artigo | `c05e98f2` | 28/12, 01h35 |
| #177 | Vídeo das espécies do BIOMAS | `7d28132e` | 28/12, 02h48 |
| #182 | Número da recuperação por WhatsApp | `ee360a4c` | 28/12, 02h48 |
| #183 | Contagem só de leitura no `medir-vps` (temporária) | `a4b34e5d` | 28/12, 04h22 |
| #184 | Simulação só de leitura no lugar da contagem (temporária) | `4cc47047` | 28/12, 04h22 |
| #185 | Fotos de perfil na tela | `7257fae1` | 28/12, 10h18 |
| #188 | BIOMAS só com registros aprovados | `5bc6fb55` | 28/12, 13h57 |
| #187 | Passo de manutenção no `medir-vps` (temporário) | `9bdecb8e` | não muda o site |
| #189 | Retirada do passo temporário | `1982bf42` | não muda o site |

Os deploys criados pelo #187 e pelo #189 foram cancelados de propósito: repetiriam o que já estava no ar.

## 2. Ajuste único de dados

Feito em 28/12, 14h08 (run 52343975654), com autorização do operador, limites fixos no workflow e cópia do banco conferida antes de gravar.

| Verificação | Resultado |
|---|---|
| Números da gravação e da simulação (run 52243355167) | iguais |
| Linhas alteradas | 35 |
| Ficheiros sem uso retirados | 4 de 4 |
| Site parado | cerca de 4 s |
| Banco depois do ajuste | `quick_check` ok; tabelas iguais ao JSON |

O passo, o ensaio e os scripts saíram no #189. O `medir-vps.yml` voltou a ser só de leitura, igual à versão de 22/12 (blob `1ae6cf9d`).

## 3. Verificação

| Verificação | Resultado |
|---|---|
| `/api/health` | `5bc6fb55` |
| `/` e `/entrar/` | 200 |
| `/api/community` sem sessão | 401 |
| Checks obrigatórios | 11 de 11 em cada PR |
| `preview.js` | 399 527 B (limite 399 982 B) |
| Fila do `deploy.yml`, antes do #190 | vazia |

Testes novos em `tests/opy/`: `recuperacao-nova`, `contato-codigo`, `contato-codigo-email-confirmado`, `google-conta-existente`,
`google-recuperacao-limites`, `repost-original`, `foto-antiga`, `conversas-grupo`, `utac063-conta-trocada`, `utac063-especie-video`,
`utac063-arquivos-da-conta`, `utac063-recuperacao-numero`, `conexao-favoritos-foto`, `utac066-biomas-aprovados` e, no Chrome,
`navegador-grupos`, `navegador-chat-sem-rede` e `navegador-fotos`.

## 4. Pendências

- D-063-1 e D-063-2, em `_logs/DIVIDA.md`.
- Os restantes pontos do plano seguem em UTAC próprios.
