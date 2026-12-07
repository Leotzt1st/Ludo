# BOARD-002 — Identidade visual e renderização

O SVG usa coordenadas normalizadas de 0 a 1000. Cada casa em pista, base, corredor e chegada tem um atributo `data-cell` com seu identificador lógico. As casas compartilhadas são claras, as estrelas são douradas, e a estrela da saída usa a cor da vaga. Cada corredor e setor de chegada seguem a cor do jogador.

As oito identificações seguem a paleta oficial e usam círculo, quadrado, triângulo, losango, estrela, hexágono, coração e cruz. Peões vetoriais têm preenchimento em camadas, símbolo e sombra. As quatro posições iniciais formam uma grade 2×2. Peças que coexistem são deslocadas visualmente. Cada movimento também possui um botão com prioridade de foco fora do SVG.

A animação lê a posição anterior do evento e interpola as casas até o destino. O estado da partida continua válido se a animação for reduzida ou interrompida.

- [Quadrado em desktop](evidence/desktop.png)
- [Octógono em desktop](evidence/octogonal.png)
- [Partida híbrida em viewport móvel](evidence/mobile.png)
