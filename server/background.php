<?php
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
  http_response_code(204);
  exit;
}

$action = isset($_GET['action']) ? $_GET['action'] : 'status';
$dir = '/storage/emulated/0/Movies/Previewer/';
if (!is_dir($dir)) @mkdir($dir, 0777, true);

$logFile = $dir . '.engine_heartbeat.json';

if ($action === 'ping') {
  $payload = [
    'ok' => true,
    'time' => time(),
    'iso' => date('c'),
    'pid' => function_exists('getmypid') ? @getmypid() : null,
    'memory' => memory_get_peak_usage(true)
  ];
  @file_put_contents($logFile, json_encode($payload));
  echo json_encode($payload);
  exit;
}

if ($action === 'status') {
  $raw = @file_get_contents($logFile);
  $hb = $raw ? json_decode($raw, true) : null;
  $alive = false;
  if ($hb && isset($hb['time'])) {
    $alive = (time() - intval($hb['time'])) < 30;
  }
  echo json_encode([
    'ok' => true,
    'alive' => $alive,
    'heartbeat' => $hb
  ]);
  exit;
}

if ($action === 'clear') {
  @unlink($logFile);
  echo json_encode(['ok' => true, 'cleared' => true]);
  exit;
}

echo json_encode(['ok' => false, 'error' => 'Unknown action. Use ping, status or clear.']);
