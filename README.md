# LTP Task Manager

Gerencie suas tarefas com praticidade e um visual moderno. Este sistema web permite criar, organizar e acompanhar tarefas com categorias, dificuldades, datas e estatísticas, oferecendo uma experiência simples e direta.

## 📌 Propósito do Sistema
O LTP Task Manager foi desenvolvido para ajudar usuários a:
- Organizar tarefas do dia a dia com prioridades e categorias
- Acompanhar progresso com contadores e produtividade
- Visualizar tarefas por data em um calendário
- Manter um perfil com pequenas métricas de engajamento

## 🚀 Instalação e Execução
Pré-requisitos:
- XAMPP (Apache + PHP + MySQL) instalado no Windows

Passos:
1. Coloque a pasta do projeto dentro de `c:/xampp/htdocs/` (ex.: `c:/xampp/htdocs/LtpPtojeto`).
2. Inicie Apache e MySQL pelo XAMPP Control Panel.
3. Configure o banco no arquivo `config.php` (host, usuário, senha, nome do banco).
4. Crie as tabelas necessárias executando o script de seed (se houver) ou utilizando `seed_basic_data.php`:
   - Prioridades (`priority`), Tipos (`type`), Status (`status`), Usuários (`users`) e Tarefas (`tasks`).
5. Acesse no navegador: `http://localhost/LtpPtojeto/`.

Observações:
- O backend expõe endpoints via `api.php` para registrar/login usuários e CRUD de tarefas.
- O front-end está em `dashboard.php` com scripts e estilos em `assets/`.

## 👥 Integrantes da Dupla
- Enzo Gabriel Menezes
- Pedro Henrique Rodrigues


