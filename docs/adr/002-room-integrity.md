# ADR 002 — Estado autoritativo e recuperação

Uma partida local usa o motor no navegador e persiste em uma chave própria. Resultados competitivos vêm exclusivamente do servidor.

Os clientes recebem um snapshot inicial e atualizações incrementais versionadas. Uma lacuna provoca novo pedido de snapshot. Uma rolagem aceita mantém seu resultado após reconexão. O servidor serializa as operações da sala no loop de eventos de um processo e persiste a aceitação antes de emitir o evento.

Uma sessão de dispositivo pode possuir mais de uma vaga. O host administra o lobby. A associação entre sessão e vaga continua sendo a única autorização para jogar. A chave de resultado é partida mais conta, para impedir dupla contabilização.

O custo desta arquitetura é que um banco SQLite pertence a um único escritor. Separar processos ou introduzir filas distribuídas exige um novo modelo de sincronização por sala.
