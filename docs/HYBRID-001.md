# HYBRID-001 — Multiplayer híbrido

Pelo lobby, use **Adicionar participante** para criar mais vagas humanas no mesmo dispositivo. Cada vaga tem nome, cor, símbolo, prontidão e autorização próprios. O limite de oito é global para a sala. Adicionar pessoas e bots é uma operação de lobby.

A sessão autenticada pode autorizar várias vagas. O cliente habilita os controles automaticamente para a vaga ativa que pertence à sua sessão. O servidor valida a vaga independentemente do dispositivo que enviou o pedido. Na reconexão, todas as vagas preservadas da sessão voltam no snapshot.

Uma pessoa pode abandonar apenas a própria vaga, sem desconectar as demais. O servidor mantém as peças e automatiza a vaga abandonada. Quando todas as vagas humanas abandonam a partida, o servidor a encerra como cancelada. O cancelamento fica fora dos resultados competitivos.
