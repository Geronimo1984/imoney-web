const CACHE = 'imoney-8e6db3ec066d'
const FILES = ["./","assets/index-C4ELm45e.css","assets/index-Dw1kLYG8.js","assets/pdf.worker.min-B5Yc7dP4.mjs","assets/pdfjs-GQ4V8ZEO.js","icon-180.png","icon-192.png","icon-512.png","index.html","manifest.webmanifest"]
// Файлы сохраняются по одному: если закрыть страницу посреди загрузки, в следующий раз докачается остальное
async function save(cache, file) {
  if (await cache.match(file, { ignoreVary: true })) return
  for (let attempt = 1; ; attempt++) {
    try {
      const answer = await fetch(new Request(file, { cache: 'no-cache' }))
      if (!answer.ok) throw new Error(file + ': ' + answer.status)
      return await cache.put(file, answer)
    } catch (e) { if (attempt === 3) throw e }
  }
}
async function saveAll() {
  const cache = await caches.open(CACHE)
  const queue = [...FILES]
  const worker = async () => { while (queue.length) await save(cache, queue.shift()) }
  await Promise.all(Array.from({ length: 6 }, worker))
}
self.addEventListener('install', e => e.waitUntil(saveAll()))
self.addEventListener('message', e => { if (e.data === 'activate') self.skipWaiting() })
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(keys => Promise.all(keys.filter(k => k.startsWith('imoney-') && k !== CACHE).map(k => caches.delete(k))))
  .then(() => self.clients.claim())))
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return
  e.respondWith(e.request.mode === 'navigate' ? page(e.request) : saved(e.request).then(hit => hit || fetch(e.request)))
})
const saved = request => caches.open(CACHE).then(c => c.match(request, { ignoreSearch: true, ignoreVary: true }))
// Сама страница — сначала из сети, чтобы по ссылке сразу открывалась новая версия; нет ответа за 2 секунды — сохранённая
async function page(request) {
  const fresh = fetch(request, { cache: 'no-cache' })
  const late = new Promise((_, reject) => setTimeout(reject, 2000))
  const answer = await Promise.race([fresh, late]).catch(() => undefined)
  return answer?.ok ? answer : await saved(request) ?? fresh
}
