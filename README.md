# Primos sonoros

Laboratório no navegador que desenha os números naturais em dez faixas e transforma essa matriz em som. Cada coluna reúne dez números consecutivos: a primeira contém 1–10, a segunda 11–20, e assim por diante.

Verde é primo, azul é par não primo e laranja é ímpar não primo (incluindo o 1). O cursor branco marca a coluna que está sendo reproduzida.

## Como abrir

Não há instalação nem build. Abra `index.html` no navegador, ou sirva a pasta com qualquer servidor estático:

```bash
python -m http.server 8080
```

O áudio só começa depois de um clique em **Play**, porque o navegador exige um gesto do usuário para liberar o som.

## Controles

- **Gerar matriz** recalcula os primos até a quantidade escolhida (de 10 a 1.000.000).
- **Velocidade** define quantas colunas avançam por segundo.
- **Somente primos** toca só as células verdes. **Todas as cores** também soa pares e ímpares. **Tom pelo intervalo** muda a nota de cada primo conforme a distância até o primo anterior da mesma faixa.
- Cada faixa tem uma nota própria a partir da frequência base. O timbre escolhido vale para os primos.
- As faixas podem ser ligadas ou desligadas. O atalho **Faixas 1, 3, 7, 9** deixa audíveis as residências que concentram todos os primos maiores que 5.
- A barra de posição, o campo **Ir para número** e o clique numa célula movem o cursor. **Seguir reprodução** rola a matriz junto com o som.

A regularidade que aparece depende da escala, da velocidade e de quais faixas estão ativas. O laboratório não demonstra um padrão novo nos primos.

## Estrutura

```
index.html      página
css/styles.css  aparência
js/app.js       crivo, desenho da matriz e áudio
```
