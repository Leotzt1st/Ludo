# Relatório de entrega — Ludo Arena

## Resultado

O checkout contém um jogo de Ludo executável para 2–8 participantes, com sete configurações, modo local para convidados, bots, salas em rede, sessões híbridas e reconexão. A interface tem tabuleiro SVG, peças interativas, painel de jogadas, chat, tutorial, preferências de acessibilidade e áudio. O build local pode continuar sem rede após armazenar seus recursos.

A implementação usa React, Vite, Node.js, Socket.IO, Zod, SQLite e módulos de regras compartilhados com verificação TypeScript nos módulos centrais. O servidor entrega a aplicação e é a autoridade das partidas em rede. O modo local usa exclusivamente o navegador. [Arquitetura](AT-001.md).

## Geometria e regras

| Jogadores | Tabuleiro | Casas | Casas seguras |
|---:|---|---:|---:|
| 2 | Quadrado com setores opostos ativos | 48 | 16 |
| 3 | Triangular | 36 | 12 |
| 4 | Quadrado clássico adaptado | 48 | 16 |
| 5 | Pentagonal | 60 | 20 |
| 6 | Hexagonal | 72 | 24 |
| 7 | Heptagonal | 84 | 28 |
| 8 | Octogonal | 96 | 32 |

Todas as rotas fecham com espaçamento seguro de três, cinco casas finais e chegada por participante. Os testes verificam continuidade, simetria funcional, identificadores e interseções. O Clássico mantém quatro peças, saída no 6, jogadas extras, limite de três 6, capturas, imunidade e chegada exata. Rápido, Equipes, Competitivo e Personalizado compartilham esse motor. [Geometria](BOARD-001.md) · [Regras](RULES-001.md).

## Validação executada

- **30 testes Node.js aprovados.** Incluem partidas rápidas completas com cada lotação via WebSocket, oito sessões simultâneas, reconexão e abandono híbridos, espectadores, concorrência, rejeição de origem, persistência e proteção contra ações de outra vaga. Nenhum teste falhou na execução final.
- **Chromium 156 aprovado.** Validação do SVG em sete lotações, jogo por teclado, continuação offline, lobby em duas sessões, terceira vaga híbrida, convite, sincronização, recarga, zoom e viewport móvel emulado. [Desktop](evidence/desktop.png) · [Octógono](evidence/octogonal.png) · [Móvel](evidence/mobile.png).
- **Firefox ESR 153.8 aprovado no teste básico.** Renderização SVG, lançamento e movimento, ativação do Service Worker. O binário Debian foi conferido pela assinatura do índice e pelo checksum do pacote.
- **HTTP e WebSocket aprovados** no servidor Vite em loopback e no build de produção em IPv4 privado da mesma instância. O teste criou uma sala nos dois ambientes.
- **Lint, typecheck e build aprovados.** O build avisa sobre diretivas de cliente do pacote Lucide. A aplicação foi testada com o bundle gerado.
- **Auditoria de dependências sem alertas ao final.** A primeira passagem sinalizou `ws` no cliente Socket.IO. A árvore foi reconstruída com a versão corrigida 8.23.1 e validada por `npm ci`, suíte e nova auditoria. [Controles de segurança](SEC-001.md).
- **7.000 simulações clássicas concluídas**, mais 700 na variante comparativa. O octógono clássico atingiu 3.629,51 turnos em média. O benchmark usa bots e RNG determinístico. [Desempenho](PERF-001.md) · [Dados brutos](evidence/simulation.json).

## Limites da validação

A LAN foi verificada no IPv4 privado da instância. Jogar entre dispositivos físicos, atravessar redes distintas, abrir em Safari e Edge, testar tecnologias assistivas, medir FPS e operar sob TLS real ainda exigem validação. Resultados do ranking público permanecem desabilitados. A especificação de entrada permite QR Code opcional e a implementação entrega código e link. A personalização já oferece avatar, tema da interface, contraste e preferências de áudio. Cosméticos adicionais para tabuleiros, peças e dados ficam para extensão.

A direção visual seguiu a descrição do anexo. Imagens de referência não acompanharam o arquivo. A revisão técnica foi feita por perspectivas internas, pois a skill LLM Council não estava disponível.

## Execução e histórico

Use `npm ci` e `npm run dev` na raiz. Para o fluxo PWA, use `npm run build` e `npm start`. Contas e snapshots de rede usam o SQLite em `data/`. O navegador salva partidas locais separadamente. [Manual de execução](../README.md).

O Git local registra a fundação em `03b525b`, as regras e a geometria em `30d8e70`, a rede e a persistência em `642614d` e a interface em `615ae51`. Custo em ferramentas, assets e serviços contratados para este trabalho: **R$ 0**. Nenhum serviço foi publicado e os commits ficaram no checkout local.
