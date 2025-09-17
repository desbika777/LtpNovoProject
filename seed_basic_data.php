<?php


require __DIR__ . '/config.php';

$data = [
    'priority' => ['Baixa', 'Média', 'Alta'],
    'type'     => ['Pessoal', 'Trabalho', 'Estudos', 'Saúde', 'Compras', 'Outros'],
    'status'   => ['Pendente', 'Em andamento', 'Concluída', 'Atrasada']
];

try {
    $pdo = db();
    $pdo->beginTransaction();

    foreach ($data['priority'] as $name) {
        $pdo->prepare('INSERT IGNORE INTO priority (name) VALUES (?)')->execute([$name]);
    }
    foreach ($data['type'] as $name) {
        $pdo->prepare('INSERT IGNORE INTO type (name) VALUES (?)')->execute([$name]);
    }
    foreach ($data['status'] as $name) {
        $pdo->prepare('INSERT IGNORE INTO status (name) VALUES (?)')->execute([$name]);
    }

    $pdo->commit();
    echo '<h3>Seed concluído com sucesso.</h3>';
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    http_response_code(500);
    echo 'Erro: ' . htmlspecialchars($e->getMessage());
}
