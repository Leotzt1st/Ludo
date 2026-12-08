# Ludo Arena

Ludo web para **2 a 8 jogadores** nos modos tradicionais e **até 20 no modo Arena**, com tabuleiros SVG procedurais, casas seguras a cada três posições, bots e partidas locais, em rede, híbridas ou com espectadores.

## Executar

Requer Node.js 24 e npm. Na raiz do checkout:

```sh
npm ci
npm run dev
```

Abra o endereço exibido no terminal. O padrão é `http://127.0.0.1:3000/`. Se a porta estiver ocupada, `npm run dev` usa uma porta livre. Para manter um endereço fixo, defina uma porta disponível em `PORT` no arquivo `.env`. O mesmo servidor entrega a interface e Socket.IO. Para testar o build de produção e o modo offline:

```sh
npm run build
npm start
```

Escolha **Local** para jogar no mesmo dispositivo. Em **Online**, crie uma sala, copie o convite e entregue o código ou link aos participantes. Cada pessoa marca sua prontidão. Para combinar pessoas no mesmo dispositivo, use **Adicionar participante** no lobby.

## Personalização e modo Arena

- No menu **Convidado / Minha conta**, abra **Avatar** para escolher uma foto ou voltar a um emoji. A foto da conta acompanha as vagas autenticadas. Convidados também podem escolher uma foto em **Configurações**. A foto aparece nas suas vagas do lobby para todos os participantes.
- Em **Configurações → Estilo do dado**, escolha Clássico, Rubi, Oceano ou Dourado. Todos continuam com seis faces e a mesma distribuição.
- O modo **Arena** aceita até 20 participantes em partidas locais ou em rede. Cada pessoa começa com uma peça na saída. A partida termina na primeira chegada, e as capturas ficam desativadas. Acima de oito pessoas, a pista usa seis casas por setor e mantém uma estrela a cada três.
- No resultado, as chegadas verificadas vêm primeiro. As demais posições consideram peças concluídas, avanço total e capturas. Empates compartilham a posição. As animações destacam até três melhores e duas últimas colocações sem sobrepor grupos e respeitam a redução de movimento.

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
