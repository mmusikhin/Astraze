import fs from 'node:fs'
const read = (f) => fs.readFileSync('dist/' + f, 'utf8')
const embed = (f, mime) => 'data:' + mime + ';base64,' + fs.readFileSync('dist/' + f).toString('base64')
const src = read('index.html')
const icon = read('star.svg').match(/<g[\s\S]*<\/g>/)[0]
const css = read(src.match(/href="(.+?\.css)"/)[1])
let bundle = read(src.match(/src="(.+?\.js)"/)[1])
const data = {}
for (const x of fs.readdirSync('dist/light').filter((file) => file.endsWith('.png')))
  data['./light/' + x] = embed('light/' + x, 'image/png')
for (const x of fs.readdirSync('dist').filter((file) => file.endsWith('.ogg')))
  data['./' + x] = embed(x, 'audio/ogg')
for (const x of fs.readdirSync('dist/material').filter((file) => file.endsWith('.webp')))
  data['./material/' + x] = embed('material/' + x, 'image/webp')
data['./material/caustic.png'] = embed('material/caustic.png', 'image/png')
if (!bundle.includes('ASTRAZE_ASSETS')) throw Error('Missing local asset resolver')
const html = src
  .replace(/<link rel="icon"[^>]+>/, '<link rel="icon" href="' + embed('star.svg', 'image/svg+xml') + '">')
  .replace(/<use href=".+?"\/>/g, () => icon.replace(' id="sigil"', ''))
  .replace(/<link rel="stylesheet".+?>/, () => '<style>' + css + '</style>')
  .replace(
    /<script type="module".+?<\/script>/,
    () =>
      '<script type="module">\n/*' +
      read('three-license.txt') +
      '*/\nglobalThis.ASTRAZE_ASSETS=' +
      JSON.stringify(data) +
      ';\n' +
      bundle +
      '\n</script>',
  )
fs.mkdirSync('outputs', { recursive: true })
fs.writeFileSync('outputs/ASTRAZE.html', html)
