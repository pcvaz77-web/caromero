# Instruções para agentes — Carômetro

- Seja objetivo. Corrija premissas incorretas e proponha uma solução melhor quando necessário.
- **Assistente SIAP:** a versão atual confirmada em 02/12/2026 é **0.28.109**. A fonte de trabalho neste projeto é `extensions/assistente-siap/`; o manifesto dessa pasta deve corresponder aos arquivos-fonte. Não use pacotes antigos, backups ou a versão de um checkout histórico como fonte da extensão em uso.
- Antes de alterar, empacotar ou publicar a extensão em qualquer novo contexto, confira `extensions/assistente-siap/manifest.json` e a versão instalada ou publicada. Se divergirem, obtenha a versão mais recente como base e preserve alterações locais antes de sincronizar. Nunca reduza a versão para aplicar uma correção.
- A versão do manifesto, sozinha, não prova que uma alteração do repositório chegou ao Chrome. Compare o arquivo alterado com a extensão instalada/publicada e informe separadamente o estado do código, da distribuição e do serviço. Em 02/12/2026, o preenchimento imediato de acertos foi integrado ao código, mas ainda não distribuído na extensão instalada.
- A página móvel da correção por QR Code fica em `services/siap-exam/public/`. Confira o arquivo servido em `https://correcao.sistemacarometro.com.br/` antes de publicar: ele pode estar à frente do checkout. Preserve as funções já publicadas.
- A correção de prova comum pelo QR Code é distinta das provas de bloco do Meu CEPI. Confirme o fluxo alvo antes de editar.
