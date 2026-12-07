<?php
require_once __DIR__ . '/../common/cors_session.php';

/**
 * 12월 말씀 묵상 댓글 API
 *
 * GET  ?counts=1               : 날짜별 댓글 개수 (로그인 불필요)
 * GET  ?date=YYYY-MM-DD        : 그날 댓글 목록 (로그인 필요)
 * POST {date, content, verse_ref?, verse_text?} : 댓글 쓰기 (로그인 필요)
 * POST {action:'delete', id}   : 댓글 삭제 (본인 또는 admin/leader)
 */
header("Content-Type: application/json; charset=UTF-8");

require_once __DIR__ . '/../common/ensure_tables.php';

function respond(int $code, array $body): void
{
    http_response_code($code);
    echo json_encode($body, JSON_UNESCAPED_UNICODE);
    exit();
}

$user = $_SESSION['user'] ?? null;
$userId = (int)($user['id'] ?? 0);
$isTeacher = in_array($user['role'] ?? '', ['admin', 'leader'], true);

try {
    if (!$pdo) throw new Exception("DB 연결 실패");
    ensureDevotionCommentsTable($pdo);

    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        if (isset($_GET['counts'])) {
            $rows = $pdo->query("SELECT DATE_FORMAT(`date`, '%Y-%m-%d') AS d, COUNT(*) AS n FROM `devotion_comments` GROUP BY `date`")->fetchAll();
            respond(200, ['status' => 'success', 'data' => array_column($rows, 'n', 'd')]);
        }

        if (!$userId) respond(401, ['status' => 'error', 'message' => '로그인하면 친구들 댓글을 볼 수 있어요.']);

        $date = $_GET['date'] ?? '';
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) respond(400, ['status' => 'error', 'message' => '날짜가 올바르지 않습니다.']);

        $stmt = $pdo->prepare("SELECT `id`, `user_id`, `name`, `verse_ref`, `verse_text`, `content`, `created_at` FROM `devotion_comments` WHERE `date` = :date ORDER BY `id` ASC");
        $stmt->execute(['date' => $date]);
        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) {
            $r['canDelete'] = $isTeacher || (int)$r['user_id'] === $userId;
            unset($r['user_id']);
        }
        respond(200, ['status' => 'success', 'data' => $rows]);
    }

    if ($_SERVER['REQUEST_METHOD'] !== 'POST') respond(405, ['status' => 'error', 'message' => '허용되지 않는 요청입니다.']);
    if (!$userId) respond(401, ['status' => 'error', 'message' => '로그인이 필요한 기능입니다.']);

    $input = json_decode(file_get_contents('php://input'), true) ?? $_POST;

    if (($input['action'] ?? '') === 'delete') {
        $id = (int)($input['id'] ?? 0);
        $sql = "DELETE FROM `devotion_comments` WHERE `id` = :id" . ($isTeacher ? '' : " AND `user_id` = :uid");
        $params = ['id' => $id] + ($isTeacher ? [] : ['uid' => $userId]);
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        if (!$stmt->rowCount()) respond(404, ['status' => 'error', 'message' => '지울 수 없는 댓글이에요.']);
        respond(200, ['status' => 'success']);
    }

    $date = trim($input['date'] ?? '');
    $content = trim($input['content'] ?? '');
    $verseRef = trim($input['verse_ref'] ?? '');
    $verseText = trim($input['verse_text'] ?? '');

    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) respond(400, ['status' => 'error', 'message' => '날짜가 올바르지 않습니다.']);
    if ($content === '') respond(400, ['status' => 'error', 'message' => '댓글 내용을 적어 주세요.']);
    if (mb_strlen($content) > 300) respond(400, ['status' => 'error', 'message' => '댓글은 300자까지 쓸 수 있어요.']);
    if (mb_strlen($verseRef) > 50 || mb_strlen($verseText) > 1000) respond(400, ['status' => 'error', 'message' => '구절 정보가 너무 깁니다.']);

    // 같은 학생이 10초 안에 연달아 쓰는 것 막기
    $stmt = $pdo->prepare("SELECT 1 FROM `devotion_comments` WHERE `user_id` = :uid AND `created_at` > (NOW() - INTERVAL 10 SECOND) LIMIT 1");
    $stmt->execute(['uid' => $userId]);
    if ($stmt->fetch()) respond(429, ['status' => 'error', 'message' => '조금 있다가 다시 써 주세요.']);

    $stmt = $pdo->prepare("INSERT INTO `devotion_comments` (`date`, `user_id`, `name`, `verse_ref`, `verse_text`, `content`) VALUES (:date, :uid, :name, :vref, :vtext, :content)");
    $stmt->execute([
        'date'    => $date,
        'uid'     => $userId,
        'name'    => trim($user['name'] ?? '익명'),
        'vref'    => $verseRef ?: null,
        'vtext'   => $verseText ?: null,
        'content' => $content,
    ]);
    respond(201, ['status' => 'success', 'id' => (int)$pdo->lastInsertId()]);

} catch (Exception $e) {
    respond(500, ['status' => 'error', 'message' => '댓글 처리 중 오류가 발생했습니다: ' . $e->getMessage()]);
}
