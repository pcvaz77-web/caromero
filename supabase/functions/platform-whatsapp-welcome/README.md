# Modelo de boas-vindas na Gupshup

Crie e envie para aprovação da Meta, no mesmo aplicativo da Gupshup usado pelo bot:

- Nome: `carometro_boas_vindas`
- Idioma: `pt_BR`
- Tipo: texto, sem cabeçalho de mídia e sem variáveis
- Corpo: `*SEJA BEM-VINDO AO SISTEMA CARÔMETRO!* Toque em Ver opções para conhecer os tutoriais e falar com nossa equipe.`
- Botão de resposta rápida: `Ver opções`

O envio automático só começa quando esse modelo aparecer como `APPROVED`. O botão envia o postback `carometro_service` para abrir o menu do Carômetro já existente. A função recusa um modelo com nome igual mas conteúdo ou botão diferentes.
