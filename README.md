# Ludo Arena

Ludo web para **2 a 8 jogadores**, com tabuleiros SVG procedurais, casas seguras a cada três posições, bots e partidas locais, em rede, híbridas ou com espectadores.

## Executar

Requer Node.js 24 e npm. Na raiz do checkout:

```sh
npm ci
npm run dev
```

Abra `http://127.0.0.1:3000/` no navegador. O mesmo servidor entrega a interface e Socket.IO. Para testar o build de produção e o modo offline:

```sh
npm run build
npm start
```

Escolha **Local** para jogar no mesmo dispositivo. Em **Online**, crie uma sala, copie o convite e entregue o código ou link aos participantes. Cada pessoa marca sua prontidão. Para combinar pessoas no mesmo dispositivo, use **Adicionar participante** no lobby.

## Configuração

| Variável | Padrão | Uso |
|---|---|---|
| `HOST` | `127.0.0.1` | Para LAN, use o IPv4 privado do anfitrião ou `0.0.0.0` em uma rede de confiança. |
| `PORT` | `3000` | Porta do servidor. |
| `DATA_DIR` | `./data` | SQLite e seus arquivos auxiliares. Faça backup do banco com suporte a WAL. |
| `PUBLIC_ORIGIN` | Origem do próprio host | Origem HTTPS exata quando operado atrás de um proxy TLS. |
| `ENABLE_RANKING` | Desligado | `1` habilita o ranking público. Deixe desligado até a validação de produção. |

Copie `.env.example` para `.env` se quiser definir valores persistentes. Para jogar pelo celular na LAN, abra o endereço privado do computador, como `http://192.168.1.10:3000/`, com ambos no mesmo Wi-Fi. O link de convite deve ser gerado a partir do mesmo endereço que os outros dispositivos conseguem acessar. Se precisar liberar a porta, restrinja a regra do firewall à rede privada.

O Service Worker funciona no build de produção em HTTPS ou no endereço de loopback da própria máquina. Um cliente LAN em HTTP pode jogar enquanto o servidor responde, mas o navegador pode impedir a instalação e o cache offline nesse endereço.

## Verificar

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
npm run simulate
```

`test:e2e` usa Chromium instalado em `/usr/bin/chromium`. Em outro sistema, aponte `LUDO_CHROMIUM` para o executável. Use `npm run test:firefox` para a verificação básica no Firefox ESR. Se necessário, indique o executável com `LUDO_FIREFOX`. Confira os demais scripts no [package.json](package.json).

- [Documentação do produto e engenharia](docs/README.md)
- [Regras oficiais](docs/RULES-001.md)
- [Relatório de validação](docs/RELATORIO.md)
