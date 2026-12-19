param($dir)
Add-Type -AssemblyName System.Speech
$lines = Get-Content "$dir/lines.json" -Raw | ConvertFrom-Json
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SelectVoice('Microsoft Zira Desktop'); $s.Rate = 0
foreach ($l in $lines) { $s.SetOutputToWaveFile("$dir/vo/$($l[0]).wav"); $s.Speak($l[1]) }
$s.SetOutputToNull()
