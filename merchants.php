<?php
declare(strict_types=1);
header('Content-Type: application/json');
header('Cache-Control: no-store');
session_start(['cookie_httponly'=>true,'cookie_samesite'=>'Strict','use_strict_mode'=>true]);
function fail(int $code,string $message):never { http_response_code($code); echo json_encode(['error'=>$message]); exit; }
$file=__DIR__.'/storage/merchants.json';
try {
 if ($_SERVER['REQUEST_METHOD']==='GET') {
   $raw=file_get_contents($file);
   if ($raw===false) throw new RuntimeException();
   echo json_encode(['merchants'=>json_decode($raw,true,512,JSON_THROW_ON_ERROR),'revision'=>hash('sha256',$raw),'admin'=>!empty($_SESSION['admin'])]); exit;
 }
 if ($_SERVER['REQUEST_METHOD']!=='POST' || ($_SERVER['HTTP_X_QRIS_REQUEST']??'')!=='1') fail(403,'Permintaan ditolak.');
 $data=json_decode(file_get_contents('php://input',false,null,0,600000),true,512,JSON_THROW_ON_ERROR);
 if (($data['action']??'')==='login') {
   $hash=getenv('QRIS_ADMIN_HASH') ?: trim((string)@file_get_contents(__DIR__.'/storage/admin.hash'));
   if (!$hash || !password_verify((string)($data['password']??''),$hash)) { usleep(500000); fail(403,'Kata sandi admin salah atau belum diatur.'); }
   session_regenerate_id(true); $_SESSION['admin']=true; echo '{}'; exit;
 }
 if (($data['action']??'')==='logout') { session_destroy(); echo '{}'; exit; }
 if (empty($_SESSION['admin'])) fail(403,'Login admin diperlukan.');
 $rows=$data['merchants']??null;
 if (!is_array($rows)||!array_is_list($rows)||count($rows)>100) fail(400,'Daftar merchant tidak valid.');
 $ids=[];
 foreach ($rows as $row) {
   $id=$row['id']??''; $p=$row['payload']??'';
   if (!is_string($id)||!preg_match('/^ID[0-9]{13}$/D',$id)||isset($ids[$id])||!is_string($p)||strlen($p)>4096||!str_starts_with($p,'000201010211')||!str_contains($p,$id)||!preg_match('/6304[0-9A-F]{4}$/D',$p)) fail(400,'Sumber QRIS tidak valid.');
   $ids[$id]=true;
 }
 $lock=fopen($file.'.lock','c'); if (!$lock||!flock($lock,LOCK_EX)) throw new RuntimeException();
 if (hash_file('sha256',$file)!==($data['revision']??'')) fail(409,'Daftar berubah di perangkat lain. Muat ulang halaman.');
 $tmp=tempnam(dirname($file),'qris'); $json=json_encode($rows,JSON_THROW_ON_ERROR);
 if (file_put_contents($tmp,$json)!==strlen($json)||!rename($tmp,$file)) throw new RuntimeException();
 echo json_encode(['revision'=>hash('sha256',$json)]);
} catch(Throwable $e){fail(500,'Data server tidak dapat dibaca atau disimpan.');}
