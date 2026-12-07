# BOARD-001 — Geometria dos tabuleiros

A extensão padrão é `12 × setores`. O quadrado construído por rotações de 90° preserva a cruz visual. Em duas vagas, os setores ativos são os opostos. Três e cinco a oito vagas usam polígonos regulares. O motor não usa coordenadas para validar ações.

| Jogadores | Geometria | Passo angular | Casas | Estrelas | Distância entre saídas |
|---:|---|---:|---:|---:|---:|
| 2 | Quadrado, 2 bases inativas | 180° entre ativos | 48 | 16 | 24 |
| 3 | Triângulo | 120° | 36 | 12 | 12 |
| 4 | Quadrado | 90° | 48 | 16 | 12 |
| 5 | Pentágono | 72° | 60 | 20 | 12 |
| 6 | Hexágono | 60° | 72 | 24 | 12 |
| 7 | Heptágono | 51,4286° | 84 | 28 | 12 |
| 8 | Octógono | 45° | 96 | 32 | 12 |

A saída é o primeiro índice do setor. A entrada é o índice imediatamente anterior à saída, somado circularmente. Um avanço que completa o percurso chega ao primeiro dos cinco passos privados. O sexto passo privado é a chegada. As arestas especiais do grafo ligam bases à saída e entradas aos respectivos corredores.

Para um setor poligonal, interpole 12 pontos ao longo da aresta entre dois vértices consecutivos e oriente as casas pela tangente. O corredor interpola pontos entre a entrada e o centro. O teste de eixos separadores verifica interseções entre casas compartilhadas e corredores usando os tamanhos da renderização. [Resultados por configuração](evidence/geometry.json).
