# ADR 001 — Fundação

## Contexto

A main inicial continha apenas o README. O anexo descreve o estilo clássico moderno e não inclui imagens. A skill LLM Council não estava disponível. A revisão foi feita por perspectivas de regras, geometria, probabilidade, redes, acessibilidade, segurança, persistência e testes.

## Decisões

- Usar 48 casas em quatro setores no quadrado padrão. O padrão circular exato de três em três é impossível com 52 casas. Para dois participantes os setores ativos são 0 e 2. Para 3 e 5–8 participantes usar polígonos regulares com 12 casas por lado.
- Representar o progresso relativo à saída. A interface SVG projeta o mesmo identificador lógico usado pelo motor. Os testes devem distinguir equivalência matemática de equilíbrio empírico.
- Usar React e Vite na interface, módulos JavaScript com JSDoc e TypeScript para verificação, Node.js e Socket.IO no servidor, SQLite local para recuperação. Um servidor serve a aplicação e o transporte no mesmo endereço. O modo local roda no navegador. LAN e redes distintas usam o mesmo protocolo. O modo híbrido autoriza cada posição por sessão.
- O servidor escolhe o dado e serializa ações síncronas por sala com versão e identificador. O modo de equipes usa posições intercaladas. Bloqueios opcionais impedem passagem e entrada de adversários em casas comuns; aliados podem atravessar e a ocupação comum permanece limitada a duas peças.
- Usar URLs relativas e recursos locais, sem serviços pagos. Publicação, TLS e validação em dispositivos físicos dependem de infraestrutura autorizada.
- A prioridade de teste é integridade geométrica, regras, autorização e reconexão. Simulações medem duração em turnos e vantagem por posição inicial, sem alterar a proteção obrigatória.
