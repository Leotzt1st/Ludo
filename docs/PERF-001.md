# PERF-001 — Medições e balanceamento

**Ambiente** — Linux x64, Node.js 24.22.3. São bots de nível Normal, regra clássica, primeira posição sorteada e quatro peças por participante. Um turno pode conter várias etapas. A duração em turnos não equivale ao tempo de uma partida entre pessoas.

| Jogadores | Partidas concluídas | Média de turnos | Máximo observado | Capturas por partida | Peças em estrelas na pista | Vitória de quem começou |
|---:|---:|---:|---:|---:|---:|---:|
| 2 | 1.000 | 142,03 | 271 | 3,22 | 71,15% | 52,0% |
| 3 | 1.000 | 187,08 | 368 | 8,72 | 68,15% | 30,7% |
| 4 | 1.000 | 370,91 | 614 | 24,63 | 68,96% | 25,4% |
| 5 | 1.000 | 678,23 | 1.308 | 52,95 | 70,02% | 21,1% |
| 6 | 1.000 | 1.228,32 | 2.536 | 106,43 | 70,36% | 18,3% |
| 7 | 1.000 | 2.133,09 | 4.573 | 197,94 | 70,79% | 14,7% |
| 8 | 1.000 | 3.629,51 | 8.137 | 351,00 | 71,11% | 11,0% |

A rodada padrão processou 19.191.320 ações em 27,749 s de parede com sete workers. A posição da última coluna é relativa à ordem de abertura. No octógono, a taxa de vitória por cor variou de 10,2% a 13,3% nessa amostra. Os resultados são descritivos para essa heurística, sem inferência sobre pessoas reais.

A amostragem de ocupação considera as peças atualmente na pista a cada 24 ações. A heurística dos bots escolhe estrelas, o que explica a ocupação acima da fração de casas protegidas. Em 100 partidas comparativas por lotação, no intervalo 6, a variante octogonal registrou 61,16% de ocupação segura, 463,90 capturas por partida e 4.400,69 turnos médios. A mudança aumentou a duração nessa rodada. A regra padrão continua em três. Bloqueios estavam desativados nas duas rodadas.

A extensão clássica para sete e oito tem alto custo de duração. O modo Rápido reduz o objetivo e pode iniciar com uma peça em jogo. Uma sessão cronometrada com pessoas é necessária para medir essa diferença em minutos. O build entrega aproximadamente 102 kB gzip de JavaScript além de CSS e fontes locais. As sessões Chromium e WebSocket validaram o fluxo funcional. FPS, consumo continuado de memória, concorrência de várias salas e latência entre redes seguem sem medição.

- [Amostra clássica completa](evidence/simulation.json)
- [Variante de intervalo 6](evidence/simulation-variant-6.json)
