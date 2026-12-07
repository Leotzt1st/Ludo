# SAFE-001 — Casas protegidas

O padrão é `trackIndex % 3 === 0`, iniciando no índice zero. Como o percurso contém múltiplos de 12 posições, o intervalo também é três entre a última estrela e a primeira. Todas as saídas integram essa distribuição. Na configuração clássica de 52 casas, o fechamento uniforme seria impossível, por isso o quadrado padrão usa 48.

Qualquer peça em uma estrela é imune à captura. Casas protegidas admitem cores diferentes e permanecem livres de bloqueios. A proteção acompanha a posição atual, inclusive quando a peça sai da zona segura. O SVG marca a estrela a partir da mesma propriedade consultada pelo motor.

As variantes personalizadas 2, 4 e 6 preservam espaçamento circular e saídas protegidas por também dividirem 12. A suíte geométrica valida cada trecho e os testes de regras verificam imunidade, coexistência e passagem.
