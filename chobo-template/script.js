// ダウンロードの数をGA4で数える(個人の情報は送らない)
document.querySelectorAll('[data-file]').forEach((a) => a.addEventListener('click', () => {
  if (typeof gtag === 'function') gtag('event', 'template_download_' + a.dataset.file);
}));
