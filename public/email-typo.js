/* Aviso de e-mail digitado errado na compra (29/12/2026).
   Um cliente digitou "gmail.comc", pagou e não recebeu o acesso. Aqui só se sugere:
   quem decide é a pessoa, e nenhum endereço fica bloqueado. */
(function(raiz,fabrica){const api=fabrica();if(typeof module==='object'&&module.exports)module.exports=api;else raiz.TrilhaEmail=api})(typeof self!=='undefined'?self:this,function(){
const COMUNS=['gmail.com','hotmail.com','outlook.com','yahoo.com.br','yahoo.com','icloud.com','live.com','uol.com.br','bol.com.br','terra.com.br','hotmail.com.br','outlook.com.br'];
// Existem de verdade e são parecidos com os de cima: nunca sugerir troca.
const VALIDOS=new Set([...COMUNS,'ymail.com','mail.com','email.com','aol.com','me.com','mac.com','msn.com','gmx.com','ig.com.br','globo.com','r7.com','proton.me','protonmail.com','zoho.com','live.com.br','rocketmail.com','googlemail.com','yahoo.es','yahoo.fr','hotmail.es','hotmail.fr','hotmail.it','outlook.es','outlook.pt','live.com.pt','sapo.pt']);
const FINAL_ERRADO=/\.(con|comc|comm|coml|cmo|ocm|vom|xom|cim|cpm|combr|com\.b|com\.bt|com\.rb|com\.be)$/;
function distancia(a,b){
  const d=Array.from({length:a.length+1},(_,i)=>[i]);
  for(let j=1;j<=b.length;j++)d[0][j]=j;
  for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++){
    d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));
    if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d[i][j]=Math.min(d[i][j],d[i-2][j-2]+1);
  }
  return d[a.length][b.length];
}
/** Devolve o e-mail corrigido, ou null quando não há nada a sugerir. */
function sugerirEmail(valor){
  const email=String(valor||'').trim().toLowerCase(),corte=email.lastIndexOf('@');
  if(corte<1)return null;
  const usuario=email.slice(0,corte),dominio=email.slice(corte+1).replace(/\.+$/,'');
  if(!dominio||/[\s@]/.test(usuario+dominio))return null;
  if(VALIDOS.has(dominio))return dominio===email.slice(corte+1)?null:usuario+'@'+dominio;
  if(dominio==='gmail.com.br'||dominio==='gmail')return usuario+'@gmail.com';
  let melhor=null,menor=9;
  for(const c of COMUNS){const n=distancia(dominio,c);if(n<menor){menor=n;melhor=c}}
  const limite=/^(gmail|hotmail|outlook)\./.test(melhor)?2:1;
  if(menor<=limite&&dominio[0]===melhor[0])return usuario+'@'+melhor;
  if(FINAL_ERRADO.test(dominio))return usuario+'@'+dominio.replace(FINAL_ERRADO,(_,f)=>/b/.test(f)?'.com.br':'.com');
  return null;
}
return {sugerirEmail};
});
