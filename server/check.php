<?php
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
  http_response_code(204);
  exit;
}

$targets = [
  '/storage/emulated/0/Movies/Previewer/',
  '/storage/emulated/0/Download/Previewer/',
  '/storage/emulated/0/DCIM/Previewer/',
  '/storage/emulated/0/Android/data/'
];

$results = [];
$anyWritable = false;

foreach ($targets as $dir) {
  if (!is_dir($dir)) {
    @mkdir($dir, 0777, true);
  }
  $exists = is_dir($dir);
  $writable = $exists && is_writable($dir);
  if ($writable) $anyWritable = true;

  // Test write
  $writeTest = false;
  if ($writable) {
    $testFile = rtrim($dir, '/') . '/.write_test_' . time() . '.tmp';
    if (@file_put_contents($testFile, 'ok') !== false) {
      $writeTest = true;
      @unlink($testFile);
    }
  }

  $results[] = [
    'dir' => $dir,
    'exists' => $exists,
    'writable' => $writable,
    'writeTest' => $writeTest
  ];
}

echo json_encode([
  'ok' => $anyWritable,
  'phpVersion' => PHP_VERSION,
  'postMaxSize' => ini_get('post_max_size'),
  'uploadMaxFilesize' => ini_get('upload_max_filesize'),
  'memoryLimit' => ini_get('memory_limit'),
  'maxExecutionTime' => ini_get('max_execution_time'),
  'sysTempDir' => sys_get_temp_dir(),
  'dirs' => $results
]);
