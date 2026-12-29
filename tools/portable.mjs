import fs from 'node:fs'
const read = (f) => fs.readFileSync('dist/' + f, 'utf8')
const embed = (f, mime) => 'data:' + mime + ';base64,' + fs.readFileSync('dist/' + f).toString('base64')
const src = read('index.html')
const icon = read('star.svg').match(/<g[\s\S]*<\/g>/)[0]
const css = read(src.match(/href="(.+?\.css)"/)[1])
let bundle = read(src.match(/src="(.+?\.js)"/)[1])
const data = {}
for (let i = 0; i < 6; i++) data['./light/' + i + '.png'] = embed('light/' + i + '.png', 'image/png')
for (const x of fs.readdirSync('dist').filter((file) => file.endsWith('.ogg')))
  data['./' + x] = embed(x, 'audio/ogg')
bundle = bundle
  .replace(/this\.loader\.loadAsync\(([^)]+\.png.)\)/, 'this.loader.loadAsync(embedded[$1])')
  .replace(/await fetch\(([^)]+\.ogg.)\)/, 'await fetch(embedded[$1])')
if (bundle.split('embedded[').length !== 3) throw Error('Missing local asset reference')
const html = src
  .replace(/<link rel="icon"[^>]+>/, '<link rel="icon" href="' + embed('star.svg', 'image/svg+xml') + '">')
  .replace(/<use href=".+?"\/>/, () => icon)
  .replace(/<link rel="stylesheet".+?>/, () => '<style>' + css + '</style>')
  .replace(
    /<script type="module".+?<\/script>/,
    () =>
      '<script type="module">\n/*' +
      read('three-license.txt') +
      '*/\nconst embedded=' +
      JSON.stringify(data) +
      ';\n' +
      bundle +
      '\n</script>',
  )
fs.mkdirSync('outputs', { recursive: true })
fs.writeFileSync('outputs/ASTRAZE.html', html)
