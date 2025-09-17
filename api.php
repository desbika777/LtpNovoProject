<?php
// API central para autenticação e tarefas.
// Rotas via parâmetro ?action=...
// Ex.: POST /LtpPtojeto/api.php?action=register
// Header: Content-Type: application/json

require __DIR__ . '/config.php';

// Habilitar CORS simples (se necessário ajustar origens)
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit; // Pré-flight
}

$action = $_GET['action'] ?? '';

// Ler JSON (para POST/PUT)
function read_json_body(): array {
    $raw = file_get_contents('php://input');
    if ($raw === false || $raw === '') return [];
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

try {
    switch ($action) {
        case 'register':
            $data = read_json_body();
            $name = trim($data['name'] ?? '');
            $email = trim($data['email'] ?? '');
            $password = $data['password'] ?? '';
            if ($name === '' || $email === '' || $password === '') {
                json_response(['error' => 'Campos obrigatórios faltando.'], 400);
            }
            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
                json_response(['error' => 'E-mail inválido.'], 400);
            }
            $hash = password_hash($password, PASSWORD_BCRYPT);
            $pdo = db();
            // Verificar duplicidade de e-mail
            $stmt = $pdo->prepare('SELECT id FROM users WHERE email = ? LIMIT 1');
            $stmt->execute([$email]);
            if ($stmt->fetch()) {
                json_response(['error' => 'E-mail já cadastrado.'], 409);
            }
            $stmtIns = $pdo->prepare('INSERT INTO users (name, email, password) VALUES (?,?,?)');
            $stmtIns->execute([$name, $email, $hash]);
            json_response(['message' => 'Usuário registrado com sucesso', 'user_id' => $pdo->lastInsertId()]);
            break;

        case 'login':
            $data = read_json_body();
            $email = trim($data['email'] ?? '');
            $password = $data['password'] ?? '';
            if ($email === '' || $password === '') {
                json_response(['error' => 'Credenciais inválidas'], 400);
            }
            $pdo = db();
            $stmt = $pdo->prepare('SELECT id, name, email, password, created_at FROM users WHERE email = ? LIMIT 1');
            $stmt->execute([$email]);
            $user = $stmt->fetch();
            if (!$user || !password_verify($password, $user['password'])) {
                json_response(['error' => 'E-mail ou senha incorretos'], 401);
            }
            unset($user['password']);
            // Token simples (NÃO usar em prod) - apenas demonstração
            $token = base64_encode(json_encode(['uid' => $user['id'], 'ts' => time()]));
            json_response(['message' => 'Login ok', 'user' => $user, 'token' => $token]);
            break;

        case 'listLookups':
            $pdo = db();
            $priority = $pdo->query('SELECT id, name FROM priority ORDER BY id')->fetchAll();
            $type = $pdo->query('SELECT id, name FROM type ORDER BY id')->fetchAll();
            $status = $pdo->query('SELECT id, name FROM status ORDER BY id')->fetchAll();
            json_response(['priority' => $priority, 'type' => $type, 'status' => $status]);
            break;

        case 'createTask':
            $data = read_json_body();
            $userId = (int)($data['user_id'] ?? 0);
            $description = trim($data['description'] ?? '');
            $typeId = $data['type_id'] ?? null;
            $priorityId = $data['priority_id'] ?? null;
            $statusId = $data['status_id'] ?? null; // pode vir null -> default pendente
            $dueDate = $data['due_date'] ?? null;   // formato YYYY-MM-DD
            if ($userId <= 0 || $description === '') {
                json_response(['error' => 'Dados insuficientes'], 400);
            }
            if (!$statusId) {
                $pdo = db();
                $statusId = $pdo->query("SELECT id FROM status WHERE name LIKE 'Pendente' LIMIT 1")->fetchColumn();
            }
            $pdo = db();

            $stmt = $pdo->prepare('INSERT INTO tasks (description, type_id, priority_id, status_id, due_date, user_id) VALUES (?,?,?,?,?,?)');
            $stmt->execute([$description, $typeId, $priorityId, $statusId, $dueDate, $userId]);
            json_response(['message' => 'Tarefa criada', 'task_id' => $pdo->lastInsertId()]);
            break;

        case 'listTasks':
            $userId = (int)($_GET['user_id'] ?? 0);
            if ($userId <= 0) json_response(['error' => 'user_id obrigatório'], 400);
            $pdo = db();
            $sql = 'SELECT t.id, t.description, t.type_id, t.priority_id, t.status_id, t.due_date, t.user_id, t.created_at, t.updated_at,
                           ty.name AS type_name, p.name AS priority_name, s.name AS status_name
                    FROM tasks t
                    LEFT JOIN type ty ON ty.id = t.type_id
                    LEFT JOIN priority p ON p.id = t.priority_id
                    LEFT JOIN status s ON s.id = t.status_id
                    WHERE t.user_id = ? ORDER BY t.due_date IS NULL, t.due_date ASC, t.id DESC';
            $stmt = $pdo->prepare($sql);
            $stmt->execute([$userId]);
            $tasks = $stmt->fetchAll();
            json_response(['tasks' => $tasks]);
            break;

        case 'updateTask':
            $id = (int)($_GET['id'] ?? 0);
            if ($id <= 0) json_response(['error' => 'id obrigatório'], 400);
            $data = read_json_body();
            $fields = [];
            $params = [];
            foreach (['description','type_id','priority_id','status_id','due_date'] as $f) {
                if (array_key_exists($f, $data)) {
                    $fields[] = "$f = ?";
                    $params[] = $data[$f] === '' ? null : $data[$f];
                }
            }
            if (!$fields) json_response(['error' => 'Nada para atualizar'], 400);
            $params[] = $id;
            $pdo = db();
            $stmt = $pdo->prepare('UPDATE tasks SET ' . implode(', ', $fields) . ' WHERE id = ?');
            $stmt->execute($params);
            json_response(['message' => 'Tarefa atualizada']);
            break;

        case 'deleteTask':
            $id = (int)($_GET['id'] ?? 0);
            if ($id <= 0) json_response(['error' => 'id obrigatório'], 400);
            $pdo = db();
            $stmt = $pdo->prepare('DELETE FROM tasks WHERE id = ?');
            $stmt->execute([$id]);
            json_response(['message' => 'Tarefa removida']);
            break;

        case 'updateUser':
            $id = (int)($_GET['id'] ?? 0);
            if ($id <= 0) json_response(['error' => 'id obrigatório'], 400);
            $data = read_json_body();
            $name = isset($data['name']) ? trim($data['name']) : null;
            $email = isset($data['email']) ? trim($data['email']) : null;
            if ($name === null && $email === null) {
                json_response(['error' => 'Nada para atualizar'], 400);
            }
            if ($email !== null) {
                if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
                    json_response(['error' => 'E-mail inválido.'], 400);
                }
                // Verificar se e-mail já está em uso por outro usuário
                $pdo = db();
                $stmtCheck = $pdo->prepare('SELECT id FROM users WHERE email = ? AND id <> ? LIMIT 1');
                $stmtCheck->execute([$email, $id]);
                if ($stmtCheck->fetch()) {
                    json_response(['error' => 'E-mail já em uso por outra conta.'], 409);
                }
            }
            $fields = [];
            $params = [];
            if ($name !== null && $name !== '') { $fields[] = 'name = ?'; $params[] = $name; }
            if ($email !== null && $email !== '') { $fields[] = 'email = ?'; $params[] = $email; }
            if (!$fields) json_response(['error' => 'Valores inválidos'], 400);
            $params[] = $id;
            if (!isset($pdo)) { $pdo = db(); }
            $stmtUpd = $pdo->prepare('UPDATE users SET ' . implode(', ', $fields) . ' WHERE id = ?');
            $stmtUpd->execute($params);
            // Return updated user
            $stmt2 = $pdo->prepare('SELECT id, name, email, created_at FROM users WHERE id = ?');
            $stmt2->execute([$id]);
            $user = $stmt2->fetch();
            json_response(['message' => 'Usuário atualizado', 'user' => $user]);
            break;

        default:
            json_response(['error' => 'Ação não encontrada'], 404);
    }
} catch (Throwable $e) {
    json_response(['error' => $e->getMessage()], 500);
}
