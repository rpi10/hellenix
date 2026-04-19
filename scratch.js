const url = "http://localhost:3001/api/proxy/fetch-epub";
fetch(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ url: "https://www.gutenberg.org/ebooks/1524.epub3.images", author: "Homer" })
}).then(r => {
  console.log("Status:", r.status);
  return r.text();
}).then(console.log).catch(console.error);
