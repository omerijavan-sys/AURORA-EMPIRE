// A small social feed app, as a model would write it: used by the agent tests and the preview test.
export const INDEX = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Pulse</title>
  <link rel="stylesheet" href="style.css">
  <script src="app.js" defer></script>
</head>
<body>
  <main class="feed">
    <h1>Pulse</h1>
    <form id="composer">
      <textarea id="text" placeholder="What's happening?" required></textarea>
      <button type="submit">Post</button>
    </form>
    <ul id="posts"></ul>
  </main>
</body>
</html>
`;
export const STYLE = `:root { color-scheme: dark; }
body {
  margin: 0;
  background: #0b0b12;
  color: #f2f2f7;
  font-family: system-ui, sans-serif;
}
.feed { max-width: 560px; margin: 0 auto; padding: 16px; }
#composer { display: flex; gap: 8px; margin-bottom: 16px; }
#composer textarea { flex: 1; background: #16161f; color: inherit; border: 1px solid #2a2a38; border-radius: 12px; padding: 10px; }
button { background: #7c5cff; color: white; border: 0; border-radius: 12px; padding: 8px 14px; cursor: pointer; }
.post { background: #16161f; border: 1px solid #2a2a38; border-radius: 14px; padding: 12px; margin-bottom: 10px; list-style: none; }
.like.liked { background: #ff3d7f; }
`;
export const APP = `const posts = [{ id: 1, text: "Welcome to Pulse", likes: 0, liked: false }];
const list = document.getElementById("posts");
const form = document.getElementById("composer");
const box = document.getElementById("text");

function render() {
  list.innerHTML = "";
  for (const p of posts) {
    const li = document.createElement("li");
    li.className = "post";
    const t = document.createElement("p");
    t.textContent = p.text;
    const b = document.createElement("button");
    b.className = "like" + (p.liked ? " liked" : "");
    b.textContent = "♥ " + p.likes;
    b.addEventListener("click", () => { p.liked = !p.liked; p.likes += p.liked ? 1 : -1; render(); });
    li.append(t, b);
    list.append(li);
  }
}
form.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = box.value.trim();
  if (!text) return;
  posts.unshift({ id: Date.now(), text, likes: 0, liked: false });
  box.value = "";
  render();
});
render();
`;
