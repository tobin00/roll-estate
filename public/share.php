<?php
// A shared result. Twitter and Facebook read the tags on this page to make their preview, and people who follow the link go straight to the game.
//   share.php?c=sf&w=337&n=7880&t=581&m=6       the page
//   share.php?...&pic=1                          its picture, drawn from the same numbers
// Nothing is stored, and only numbers and a known city are ever used, so there is nothing here to misuse.
const CITIES = ['dc' => ['Washington, DC', 5], 'sf' => ['San Francisco', 6], 'seattle' => ['Seattle', 6], 'newyork' => ['New York City', 6], 'amsterdam' => ['Amsterdam', 5]];
$c = isset(CITIES[$_GET['c'] ?? '']) ? $_GET['c'] : 'sf'; [$city, $all] = CITIES[$c];
$num = fn($k, $max) => max(0, min($max, (int) ($_GET[$k] ?? 0)));
$w = $num('w', 2000); $n = $num('n', 99999); $t = $num('t', 359999); $m = $num('m', $all); $won = $m === $all && $t > 0;
$time = $t >= 3600 ? sprintf('%d:%02d:%02d', $t / 3600, $t / 60 % 60, $t % 60) : sprintf('%d:%02d', $t / 60, $t % 60);
$facts = array_filter([$w ? "$w m wide" : '', $n ? number_format($n) . ' things' : '', $won ? $time : "$m of $all landmarks"]);

if (isset($_GET['pic'])) {
    header('Cache-Control: public, max-age=604800'); $plain = __DIR__ . "/share-$c.jpg";
    if (!function_exists('imagettftext') || !($im = @imagecreatefromjpeg($plain))) { header('Content-Type: image/jpeg'); readfile($plain); exit; }
    $ink = imagecolorallocate($im, 31, 42, 68); $paper = imagecolorallocate($im, 255, 246, 230); $red = imagecolorallocate($im, 216, 48, 58); $sun = imagecolorallocate($im, 255, 210, 74);
    $big = __DIR__ . '/titan.ttf'; $small = __DIR__ . '/nunito.ttf'; $wide = function ($size, $font, $s) { $b = imagettfbbox($size, 0, $font, $s); return $b[2] - $b[0]; };
    $size = 46; while ($wide($size, $big, $city) > 560) $size -= 2;
    $far = 78 + $wide($size, $big, $city); $x = 78; foreach ($facts as $f) $x += $wide(20, $big, $f) + 40; $far = max($far, $x - 12) + 38; // as wide as what is on it
    imagefilledrectangle($im, 40, 352, $far, 590, $red); imagesetthickness($im, 4); imagerectangle($im, 52, 364, $far - 12, 578, $paper);
    imagettftext($im, 22, 0, 78, 412, $paper, $small, $won ? 'I rolled up all of' : "I'm rolling up"); imagettftext($im, $size, 0, 76, 478, $paper, $big, $city);
    $x = 78; foreach ($facts as $f) { $l = $wide(20, $big, $f); imagefilledrectangle($im, $x, 506, $x + $l + 28, 552, $sun); imagettftext($im, 20, 0, $x + 14, 539, $ink, $big, $f); $x += $l + 40; }
    header('Content-Type: image/jpeg'); imagejpeg($im, null, 88); exit;
}
$dir = rtrim(dirname($_SERVER['SCRIPT_NAME']), '/') . '/'; $home = 'https://coziahr.com' . $dir; $q = http_build_query(['c' => $c, 'w' => $w, 'n' => $n, 't' => $t, 'm' => $m]); $e = fn($s) => htmlspecialchars($s, ENT_QUOTES);
$title = $won ? "I rolled up all of $city in $time" : "I'm rolling up $city"; $play = "$home?city=$c"; $about = implode(', ', $facts) . '. Roll a ball through the real city, from a lucky penny to the landmarks. Free to play in your browser.';
header('Content-Type: text/html; charset=utf-8'); header('Cache-Control: public, max-age=3600');
?><!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title><?= $e($title) ?> | Roll Estate</title>
<meta name="description" content="<?= $e($about) ?>">
<meta property="og:type" content="website"><meta property="og:site_name" content="Roll Estate">
<meta property="og:title" content="<?= $e($title) ?>"><meta property="og:description" content="<?= $e($about) ?>">
<meta property="og:url" content="<?= $e("{$home}share.php?$q") ?>">
<meta property="og:image" content="<?= $e("{$home}share.php?$q&pic=1") ?>"><meta property="og:image:type" content="image/jpeg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0; url=<?= $e($play) ?>">
</head><body style="font: 18px sans-serif; text-align: center; padding: 20vh 20px"><a href="<?= $e($play) ?>">Play Roll Estate</a></body></html>
