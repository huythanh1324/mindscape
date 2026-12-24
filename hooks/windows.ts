import type { EngineInterface } from 'claude-code'

import type { Saved } from './picture'

// Both scripts use single quotes alone, so they pass through a command line whole.

/** Opens the Windows file window over the app and prints the path picked, as base64 of UTF-8. */
const PICK = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false; Opacity = 0; StartPosition = 'CenterScreen' }
$owner.Show()
$owner.Activate()
$window = New-Object System.Windows.Forms.OpenFileDialog
$window.Title = 'Choose a background image'
$window.Filter = 'Images|*.jpg;*.jpeg;*.png;*.bmp;*.gif;*.tif;*.tiff;*.webp;*.heic;*.avif|All files|*.*'
if ($window.ShowDialog($owner) -eq 'OK') { [Console]::Out.Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($window.FileName))) }
$owner.Dispose()
`

/** Redraws the image named in BACKGROUND_IMAGE, or without one sent in as base64, turned upright, and prints it as JSON. */
const REDRAW = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$path = $env:BACKGROUND_IMAGE
$bytes = if ($path) { [IO.File]::ReadAllBytes($path) } else { [Convert]::FromBase64String([Console]::In.ReadToEnd()) }
$source = New-Object IO.MemoryStream (,$bytes)
try { $image = [Drawing.Image]::FromStream($source) } catch {
  Add-Type -AssemblyName PresentationCore, WindowsBase
  $source.Position = 0
  $frame = [Windows.Media.Imaging.BitmapDecoder]::Create($source, 'PreservePixelFormat', 'OnLoad').Frames[0]
  $encoder = New-Object Windows.Media.Imaging.PngBitmapEncoder
  $encoder.Frames.Add($frame)
  $memory = New-Object IO.MemoryStream
  $encoder.Save($memory)
  $image = [Drawing.Image]::FromStream($memory)
}
if ($image.PropertyIdList -contains 274) {
  switch ($image.GetPropertyItem(274).Value[0]) { 3 { $image.RotateFlip('Rotate180FlipNone') } 6 { $image.RotateFlip('Rotate90FlipNone') } 8 { $image.RotateFlip('Rotate270FlipNone') } }
}
Add-Type -Path $env:BACKGROUND_CODE -ReferencedAssemblies System.Drawing
[Console]::Out.Write([Redraw]::Run($image))
`

const fromBase64 = (text: string) => Uint8Array.from(atob(text), letter => letter.charCodeAt(0))

const powershell = (script: string) => ['powershell.exe', '-NoProfile', '-STA', '-Command', script]

/** Whether this computer has the file window and image tools the panel uses. */
export async function canChoose($: EngineInterface): Promise<boolean> {
  return (await $.env.get('OS')) === 'Windows_NT'
}

/** The image file the person picks, or undefined when they close the window. */
export async function pickFile($: EngineInterface): Promise<string | undefined> {
  const { exitCode, stdout } = await $.process.run(powershell(PICK), { timeoutMs: 600_000 })

  if (exitCode !== 0) throw new Error('The file window could not open.')
  const picked = stdout.trim()

  return picked === '' ? undefined : new TextDecoder().decode(fromBase64(picked))
}

/** The image at a path, or in base64, redrawn as flat shapes of color. */
export async function redraw($: EngineInterface, image: { path: string } | { base64: string }): Promise<Saved> {
  const { exitCode, stdout } = await $.process.run(powershell(REDRAW), {
    env: { BACKGROUND_IMAGE: 'path' in image ? image.path : '', BACKGROUND_CODE: `${$.plugin.root}/windows/Redraw.cs` },
    ...('base64' in image && { stdin: image.base64 }),
    timeoutMs: 60_000,
  })

  if (exitCode !== 0 || !stdout.startsWith('{')) throw new Error('Windows could not read that file as an image.')

  return JSON.parse(stdout) as Saved
}
