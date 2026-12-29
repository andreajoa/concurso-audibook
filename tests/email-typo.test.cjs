const test=require('node:test'),assert=require('node:assert');
const {sugerirEmail}=require('../public/email-typo.js');
test('sugere a correção dos erros comuns de digitação',()=>{
  for(const [errado,certo] of [['a@gmail.comc','a@gmail.com'],['a@gmial.com','a@gmail.com'],['A@Gmail.con ','a@gmail.com'],['a@gmail.co','a@gmail.com'],['a@gmail.com.br','a@gmail.com'],['a@gmai.con','a@gmail.com'],['a@hotmail.con','a@hotmail.com'],['a@hotmal.com','a@hotmail.com'],['a@outlok.com','a@outlook.com'],['a@yaho.com.br','a@yahoo.com.br'],['a@iclod.com','a@icloud.com'],['a@empresa.con','a@empresa.com'],['a@empresa.combr','a@empresa.com.br'],['a@gmail.com.','a@gmail.com']])
    assert.equal(sugerirEmail(errado),certo,errado);
});
test('não incomoda quem digitou certo',()=>{
  for(const e of ['a@gmail.com','a@ymail.com','a@mail.com','a@email.com','a@bol.com.br','a@uol.com.br','a@yahoo.com','a@yahoo.com.br','a@ig.com.br','a@educacao.sp.gov.br','a@ufg.br','a@prof.educacao.sp.gov.br','a@empresa.com.br','a@colombia.co','a@gmx.com','a@protonmail.com','a@hotmail.fr','','a','a@'])
    assert.equal(sugerirEmail(e),null,e);
});
