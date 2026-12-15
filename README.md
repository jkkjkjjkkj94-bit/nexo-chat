# Nexo Club — Clube empresarial | v0.6.0

Aplicativo web responsivo em HTML/CSS/JavaScript, com integração Supabase Auth, PostgreSQL, Realtime e Storage. Não inclui dados fictícios, servidor próprio ou chaves privadas. Nome provisório.

## Instalação
1. O projeto `ksausfixknztgmupqopz` (nexo-chat, São Paulo) já recebeu a migração. **Não execute `schema.sql` novamente nesse projeto.** O arquivo serve como referência para novas instalações independentes.
2. `config.js` já contém a URL e a chave publishable real desse projeto. Nunca use `service_role` ou secret key no navegador.
3. Habilite Email no Supabase Auth. Para testes fechados sem confirmação, desative Confirm email no painel; para produção, recomenda-se confirmação de e-mail e proteção contra abuso. O cadastro usa signUp e o login signInWithPassword. Contas existentes não são excluídas. Desative Phone se não for usado, após planejar a migração de eventuais contas telefônicas.
4. Na pasta do projeto execute `python -m http.server 8000` e abra `http://localhost:8000`. Não abra por file://. A biblioteca Supabase JS está fixada na versão 2.49.4 via CDN; para produção, use npm com dependências fixadas e lockfile, audite e hospede o bundle.
5. Para publicar, hospede os arquivos estáticos em HTTPS (por exemplo, GitHub Pages). O SQL é para o servidor; não é necessário publicar `schema.sql` nem README.

## Teste manual com duas contas (A e B) em navegadores separados
- Cadastre duas contas por e-mail e senha (confirme os e-mails se exigido pelo Supabase), crie perfis distintos. Em B, habilite a descoberta do perfil nas configurações. A procura B pelo username exato e abre uma conversa. B deve receber a conversa.
- Envie texto de A; B deve receber por Realtime. Confira os estados de enviada, entregue após sincronização do destinatário e lida após abrir a conversa visível. Verifique digitação e status online (opt-in).
- Teste resposta, edição, exclusão lógica, anexos de até 25 MB, pesquisa e carregar mensagens anteriores. Teste grupo com até 20 convidados (21 participantes).
- Confira arquivamento e silêncio independentes em A e B, tema, perfil e foto, bloqueio e denúncia.
- Com uma terceira conta C, tente consultar os IDs das conversas e mensagens de A/B diretamente via API. Resultado esperado: sem linhas. Tente inserir mensagem, alterar remetente, acessar arquivo privado ou alterar preferências de A: negado. Confira que denúncias não são legíveis pela API autenticada e que usuário anônimo não tem acesso às tabelas.
- Confirme que B não consegue enviar mensagens diretas a A depois do bloqueio. Em grupos compartilhados o bloqueio não remove mensagens nem participantes.
- Confira notificações com aba aberta em segundo plano e permissão do navegador. Não há push com aplicativo fechado.

## Segurança e limitações da versão
- RLS em todas as tabelas Nexo, permissões de colunas, funções privilegiadas internas com search_path fixo, buckets privados com URLs assinadas de 90 segundos. Mensagens de grupos/conversas são acessíveis aos membros; isto não é criptografia ponta a ponta. A infraestrutura e administradores autorizados do banco podem ter acesso ao conteúdo.
- A descoberta e exibição online são desativadas por padrão. Descoberta ativada torna o perfil consultável por outros usuários autenticados; o front pesquisa por username exato. Grupos são criados com convidados descobríveis ou contatos existentes; fluxo de convites com aceitação e administração/saída de grupos não incluído. Não há garantia de que um contato seja quem diz ser.
- Anexos são arquivos selecionados no dispositivo (não gravação de áudio dentro do app). Tipos e tamanhos permitidos por bucket; verificação de conteúdo/malware, quotas e política de retenção ainda precisam ser implementadas. Exclusão lógica remove a mensagem do acesso normal, mas não limpa arquivos antigos automaticamente; links já emitidos podem funcionar até expirar. Avatares antigos também não são limpos.
- Denúncias são gravadas no banco; painel, revisão humana, escalonamento, rate limiting por usuário e ferramentas de moderação não estão implementados. Não publicar como serviço aberto antes desses controles, dos fluxos de consentimento e de uma auditoria de segurança e privacidade.
- Presença/typing e recibos usam atualizações de banco e polling de recuperação, não protocolo dedicado de presença. Para escala, implementar consultas agregadas, paginação da lista de chats, Broadcast privado, filas, push e testes de carga. Recibos são marcadores de sincronização/visualização por conversa, não prova de leitura humana.
- A versão usa data API e assinaturas Realtime reais; configuração e testes integrados são responsabilidade da etapa de implantação. A migração foi aplicada ao projeto exclusivo Nexo; o site ainda não foi publicado. A conexão HTTP e o teste entre duas sessões reais não puderam ser executados neste ambiente por falta de resolução DNS. Não há E2EE, chamadas de voz/vídeo, push offline, recuperação de conta em caso de perda do número ou app nativo.

## Arquivos
- `index.html`: estrutura visual, autenticação e diálogo.
- `style.css`: design monocromático, tema e responsividade.
- `app.js`: autenticação, consultas, eventos, mensagens, anexos e configurações.
- `config.js`: URL e chave pública.
- `schema.sql`: tabelas, índices, funções, RLS, Storage e publicação Realtime.

## Clube empresarial v0.6.0
Migração aplicada ao projeto existente: perfis de empresa, especialidade, cidade comercial, diretório opcional, vagas por especialidade em novos grupos e agenda de reuniões. A exclusividade compara o texto normalizado e fixa a vaga na criação; grupos antigos permanecem intactos. Não há cobrança, assinatura ativa, aprovação de membros, IA de networking ou serviço de vídeo próprio. O organizador pode incluir link externo HTTPS. Não disponibilizar publicamente sem moderação, controles de acesso e testes de segurança.
