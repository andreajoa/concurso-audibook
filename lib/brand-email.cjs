const fs = require("node:fs");
const path = require("node:path");
const template = fs.readFileSync(path.join(__dirname, "layout_aprovado.html"), "utf8");
function esc(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function brandEmail({title, label, body, footer = "", url, cta, pre = title}) {
  const fields = {
    subject: esc(title), title: esc(title), pre: esc(pre), label: esc(label),
    intro: body, footer: footer ? `<br>${footer}` : "", url: esc(url || "https://www.concursotrilhaaprova.online/"),
    cta: esc(url && cta ? cta : "Abrir Trilha Aprova"),
    note: "Precisa de ajuda com seu acesso ou material? Fale com a equipe pelo suporte no rodapé.",
  };
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => fields[key] ?? "");
}
module.exports = { brandEmail };
