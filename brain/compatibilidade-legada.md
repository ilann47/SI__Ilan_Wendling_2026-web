> Links: [[core]] · [[auth]] · [[paridade-api]] · [[eventos]] · [[pagamentos]] · [[clientes]] · [[logistica]] · [[fornecedores]] · [[rh]] · [[conveniencia]] · [[estoque]]

# Compatibilidade Legada

## Objetivo

Preservar integralmente as funcionalidades anteriores e conduzi-las, módulo a
módulo, ao mesmo contrato multiempresa adotado pelas capacidades enterprise.

## Contexto

O shell multiempresa havia substituído a tabela de rotas e o menu anteriores,
embora páginas, configurações CRUD, tipos e APIs legadas continuassem presentes.
A restauração corrigiu a regressão funcional. A etapa seguinte não é uma
descontinuação: é o retrofit tenant-aware dos contratos `/api/*`, preservando
URLs quando possível e proibindo seleção de organização por payload ou header.

## Fluxo (camadas da arquitetura)

```text
AppLayout
  -> grupo funcional legado
  -> PatioPage, RelatoriosPage ou CrudResourcePage
  -> ResourceConfig
  -> api/client
  -> controller legado /api/*
```

## Endpoints (se houver)

As telas consomem os contratos legados já existentes sob `/api/*`, incluindo
pátio e movimentações, notas de entrada/saída/serviço, financeiro, cadastros,
conveniência, logística, geografia, RH e usuários.

## Estrutura de Dados (DTOs, Entidades)

`allConfigs` registra os CRUDs compartilhados, enquanto Notas Fiscais, Contas a
Pagar/Receber, Estoque, Ordens de Serviço, `PatioPage` e `RelatoriosPage` possuem
páginas dedicadas. `App.tsx` materializa as rotas correspondentes e
`areaNavigation.tsx` organiza os acessos por processo no cabeçalho (`HeaderAreaNavigation`).

## Integrações externas (se houver)

Nenhuma nova integração. As telas chamam somente o backend existente (`VITE_API_BASE_URL`).

## Tratamento de Erros

Permanece centralizado em `api/client`, `formValidation.ts` (`problem.erros`) e nos
componentes de formulário/CRUD. Os módulos operacionais, cadastrais, fiscais,
financeiros e de estoque (ondas V38 a V57) operam isolados pela organização ativa no
JWT contextual; apenas Geografia (`paises`, `estados`, `cidades`) e Usuários de
plataforma (`/api/usuarios`) permanecem globais por definição de domínio.

## Testes (curl ou equivalente)

`App.test.tsx` protege rotas representativas de operação, fiscal e conveniência.
`HeaderAreaNavigation.test.tsx` e `hubModules.test.ts` protegem os processos e permissões de menu.

## Decisões Técnicas

- Os módulos antigos e enterprise coexistem no mesmo shell.
- Nenhum contrato legado foi reimplementado ou substituído por mock.
- A compatibilidade não concede semântica tenant-aware a endpoints que não a têm.
- A migração do legado para organização é parte obrigatória do produto e exige
  alteração explícita no backend antes de qualquer tela ser declarada isolada.
- Paridade funcional e paridade tenant-aware são critérios independentes.
- Dados históricos sem proprietário continuam visíveis apenas pelo fluxo de
  reconciliação autorizado; o frontend não atribui tenant implicitamente.

## Módulos relacionados

- [[core]]
- [[auth]]
- [[paridade-api]]
- [[eventos]]
- [[pagamentos]]
- [[clientes]]
- [[logistica]]
- [[fornecedores]]
- [[rh]]

## Histórico (data + ação)

| Data | Ação |
|---|---|
| 2026-08-03 | Restaura rotas e navegação legadas ao lado dos módulos de eventos. |
| 2026-08-03 | Torna permanente a integração dos módulos legados e registra o retrofit multi-tenant obrigatório. |
| 2026-08-03 | Registra pagamentos como primeira fatia legada adaptada ao JWT contextual V38. |
| 2026-08-03 | Registra Clientes como segunda fatia legada adaptada ao JWT contextual V40. |
| 2026-08-03 | Registra Transportadoras como terceira fatia adaptada ao JWT contextual V41. |
| 2026-08-03 | Registra veículos e vínculos de frota como extensão tenant-aware V48. |
| 2026-08-03 | Registra Fornecedores como quarta fatia adaptada ao JWT contextual V42. |
| 2026-08-03 | Registra Cargos como quinta fatia adaptada ao JWT contextual V43. |
| 2026-08-03 | Registra Funcionários como extensão tenant-aware da fatia de RH. |
| 2026-08-03 | Registra a compatibilidade temporária de ProdutoFornecedor, notas, estoque e relatórios fora da onda V50-V52. |
| 2026-08-03 | Remove ProdutoFornecedor da compatibilidade global após V53; notas, estoque e relatórios permanecem pendentes. |
| 2026-08-03 | Retira posição/razão da compatibilidade após V54; notas e relatório gerencial legado permanecem preservados. |
