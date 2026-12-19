<?php
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
  http_response_code(204);
  exit;
}

$mode = isset($_GET['mode']) ? $_GET['mode'] : 'base64';
$filenameParam = isset($_GET['filename']) ? $_GET['filename'] : '';

function cleanName($name, $defaultExt = 'webm') {
  $name = basename((string)$name);
  $name = preg_replace('/[^a-zA-Z0-9._-]/', '_', $name);
  if ($name === '' || $name === '.' || $name === '..') {
    $name = 'preview_' . time() . '.' . $defaultExt;
  }
  if (!preg_match('/\.(webm|mp4|gif)$/i', $name)) {
    $name .= '.' . $defaultExt;
  }
  return $name;
}

function getTargetDirs() {
  return [
    '/storage/emulated/0/Movies/Previewer/',
    '/storage/emulated/0/Download/Previewer/',
    '/storage/emulated/0/DCIM/Previewer/'
  ];
}

function ensureDir(&$chosenDir) {
  foreach (getTargetDirs() as $dir) {
    if (!is_dir($dir)) {
      @mkdir($dir, 0777, true);
    }
    if (is_dir($dir) && is_writable($dir)) {
      $chosenDir = $dir;
      return true;
    }
  }
  return false;
}

function notifyGallery($path) {
  // MediaScanner broadcast (agar shell exec allowed ho)
  @exec('am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file://' . escapeshellarg($path) . ' >/dev/null 2>&1');

  // Alternative MediaStore scan intent (kuch ROMs ke liye)
  @exec('content call --uri content://media/external/file --method scan_file --arg ' . escapeshellarg($path) . ' >/dev/null 2>&1');
}

// ---------- STATUS ----------
if ($mode === 'status') {
  $dir = null;
  $ok = ensureDir($dir);
  echo json_encode([
    'ok' => $ok,
    'writableDir' => $dir,
    'phpVersion' => PHP_VERSION,
    'uploadMax' => ini_get('upload_max_filesize'),
    'postMax' => ini_get('post_max_size'),
    'memoryLimit' => ini_get('memory_limit')
  ]);
  exit;
}

// ---------- CHUNK STORAGE ----------
$tmpBase = rtrim(sys_get_temp_dir(), '/\\') . '/previewer_chunks';

// ---------- CHUNK INIT ----------
if ($mode === 'chunk_init') {
  if (!is_dir($tmpBase)) {
    @mkdir($tmpBase, 0777, true);
  }
  echo json_encode([
    'ok' => is_dir($tmpBase) && is_writable($tmpBase),
    'tmp' => $tmpBase
  ]);
  exit;
}

// ---------- CHUNK PART ----------
if ($mode === 'chunk_part') {
  $token = isset($_GET['token']) ? preg_replace('/[^a-zA-Z0-9_-]/', '', $_GET['token']) : '';
  $index = isset($_GET['index']) ? intval($_GET['index']) : -1;
  $total = isset($_GET['total']) ? intval($_GET['total']) : 0;
  $filename = cleanName($filenameParam);

  if ($token === '' || $index < 0 || $total <= 0) {
    echo json_encode(['ok' => false, 'error' => 'Invalid chunk parameters']);
    exit;
  }

  if (!is_dir($tmpBase)) {
    @mkdir($tmpBase, 0777, true);
  }

  $raw = file_get_contents('php://input');
  if ($raw === false) {
    echo json_encode(['ok' => false, 'error' => 'Empty chunk body']);
    exit;
  }

  $partPath = $tmpBase . '/' . $token . '.part';
  $fp = @fopen($partPath, 'ab');
  if (!$fp) {
    echo json_encode(['ok' => false, 'error' => 'Cannot open temporary chunk file']);
    exit;
  }
  $written = @fwrite($fp, $raw);
  @fclose($fp);

  if ($written === false) {
    echo json_encode(['ok' => false, 'error' => 'Chunk write failed']);
    exit;
  }

  // Last chunk -> finalize
  if ($index === $total - 1) {
    $dir = null;
    if (!ensureDir($dir)) {
      @unlink($partPath);
      echo json_encode(['ok' => false, 'error' => 'No writable storage directory found']);
      exit;
    }

    $finalPath = $dir . $filename;

    // Agar same naam ki file pehle se ho to unique banao
    if (file_exists($finalPath)) {
      $info = pathinfo($finalPath);
      $finalPath = $dir . $info['filename'] . '_' . time() . '.' . $info['extension'];
    }

    $moved = @rename($partPath, $finalPath);
    if (!$moved) {
      $copied = @copy($partPath, $finalPath);
      @unlink($partPath);
      if (!$copied) {
        echo json_encode(['ok' => false, 'error' => 'Final file save failed']);
        exit;
      }
    }

    notifyGallery($finalPath);

    echo json_encode([
      'ok' => true,
      'done' => true,
      'path' => $finalPath,
      'size' => @filesize($finalPath)
    ]);
    exit;
  }

  echo json_encode([
    'ok' => true,
    'done' => false,
    'index' => $index,
    'received' => strlen($raw)
  ]);
  exit;
}

// ---------- BINARY UPLOAD ----------
if ($mode === 'binary') {
  $filename = cleanName($filenameParam);
  $dir = null;
  if (!ensureDir($dir)) {
    echo json_encode(['ok' => false, 'error' => 'Storage not writable']);
    exit;
  }

  $raw = file_get_contents('php://input');
  if ($raw === false || strlen($raw) < 16) {
    echo json_encode(['ok' => false, 'error' => 'Empty or too small upload']);
    exit;
  }

  $finalPath = $dir . $filename;
  if (file_exists($finalPath)) {
    $info = pathinfo($finalPath);
    $finalPath = $dir . $info['filename'] . '_' . time() . '.' . $info['extension'];
  }

  $written = @file_put_contents($finalPath, $raw);
  if ($written === false) {
    echo json_encode(['ok' => false, 'error' => 'Write failed: ' . $finalPath]);
    exit;
  }

  notifyGallery($finalPath);

  echo json_encode([
    'ok' => true,
    'path' => $finalPath,
    'size' => $written
  ]);
  exit;
}

// ---------- DEFAULT: BASE64 JSON ----------
$raw = file_get_contents('php://input');
$data = json_decode($raw, true);

if (!$data || empty($data['base64']) || empty($data['filename'])) {
  echo json_encode(['ok' => false, 'error' => 'Missing filename or base64 data']);
  exit;
}

$filename = cleanName($data['filename']);
$dir = null;
if (!ensureDir($dir)) {
  echo json_encode(['ok' => false, 'error' => 'Storage not writable']);
  exit;
}

$bytes = base64_decode($data['base64'], true);
if ($bytes === false) {
  echo json_encode(['ok' => false, 'error' => 'Base64 decode failed']);
  exit;
}

$finalPath = $dir . $filename;
if (file_exists($finalPath)) {
  $info = pathinfo($finalPath);
  $finalPath = $dir . $info['filename'] . '_' . time() . '.' . $info['extension'];
}

$written = @file_put_contents($finalPath, $bytes);
if ($written === false) {
  echo json_encode(['ok' => false, 'error' => 'Write failed: ' . $finalPath]);
  exit;
}

notifyGallery($finalPath);

echo json_encode([
  'ok' => true,
  'path' => $finalPath,
  'size' => $written
]);
