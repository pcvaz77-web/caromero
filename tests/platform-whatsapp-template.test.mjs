import test from 'node:test';
import assert from 'node:assert/strict';
import {componentsFor,supported} from '../supabase/functions/platform-whatsapp-campaign/template.ts';
import {gupshupMessage} from '../supabase/functions/platform-whatsapp-campaign/gupshup.ts';

const template = {
  name:'carometro_novidade',language:'pt_BR',category:'MARKETING',status:'APPROVED',
  components:[
    {type:'HEADER',format:'IMAGE'},
    {type:'BODY',text:'Novidade do Carômetro: {{1}}'},
    {type:'BUTTONS',buttons:[
      {type:'URL',text:'Conhecer',url:'https://sistemacarometro.com.br/{{1}}'},
      {type:'PHONE_NUMBER',text:'Falar com atendente',phone_number:'+5511999999999'}
    ]}
  ]
};
const campaign = {
  id:'test',message_body:'Veja a novidade da frequência.',
  video_url:'https://sistemacarometro.com.br/planos',
  cover_url:'https://sistemacarometro.com.br/capa.png',
  target_roles:['teacher'],target_school_id:null,status:'draft'
};

test('monta imagem, texto e botão de link aprovado',()=>{
  assert.equal(supported(template),true);
  assert.deepEqual(componentsFor(template,campaign),[
    {type:'header',parameters:[{type:'image',image:{link:campaign.cover_url}}]},
    {type:'body',parameters:[{type:'text',text:campaign.message_body}]},
    {type:'button',sub_type:'url',index:'0',parameters:[{type:'text',text:'planos'}]}
  ]);
});

test('recusa link fora do domínio aprovado no modelo comum e capa ausente',()=>{
  assert.throws(()=>componentsFor(template,{...campaign,video_url:'https://outro.example/planos'}),/link_does_not_match_template/);
  assert.throws(()=>componentsFor(template,{...campaign,cover_url:null}),/image_required/);
});

test('modelo de novidades aceita mensagem sem link nem capa escolhidos',()=>{
  const approved={...template,name:'carometro_novidades',id:'00000000-0000-4000-8000-000000000123'};
  const plain={...campaign,video_url:null,cover_url:null};
  const components=componentsFor(approved,plain);
  assert.equal(components[0].parameters[0].image.link,
    'https://sistemacarometro.com.br/carometro-icon-512.png');
  assert.equal(components[2].parameters[0].text,'index.html');
  const request=gupshupMessage(approved,plain,'+5561996812514','556198971069','Carometro');
  assert.match(request.get('message'),/carometro-icon-512\.png/);
  assert.deepEqual(JSON.parse(request.get('template')).params,[plain.message_body,'index.html']);
});

test('modelo de novidades coloca link externo no corpo e preserva o botão aprovado',()=>{
  const approved={...template,name:'carometro_novidades',id:'00000000-0000-4000-8000-000000000123'};
  const external={...campaign,video_url:'https://youtu.be/2bA3mbJd5Ko'};
  const components=componentsFor(approved,external);
  assert.equal(components[1].parameters[0].text,
    `${campaign.message_body}\n\nLink: https://youtu.be/2bA3mbJd5Ko`);
  assert.equal(components[2].parameters[0].text,'index.html');
  const request=gupshupMessage(approved,external,'+5561996812514','556198971069','Carometro');
  assert.deepEqual(JSON.parse(request.get('template')).params,
    [components[1].parameters[0].text,'index.html']);
  assert.throws(()=>componentsFor(approved,external,{0:external.video_url}),
    /link_does_not_match_template/);
  assert.throws(()=>componentsFor(approved,{...external,message_body:'x'.repeat(480)}),
    /message_too_long_for_whatsapp/);
});

test('modelo de comunicados usa texto variável, link opcional e capa padrão',()=>{
  const notice={...template,name:'carometro_comunicados',
    components:[{type:'HEADER',format:'IMAGE'},
      {type:'BODY',text:'Olá! A equipe do Carômetro tem um comunicado sobre a plataforma: {{1}}. Se precisar de ajuda, responda a esta mensagem.'}]};
  const content={...campaign,video_url:'https://youtu.be/2bA3mbJd5Ko',cover_url:null};
  const parts=componentsFor(notice,content);
  assert.equal(parts.length,2);
  assert.equal(parts[0].parameters[0].image.link,
    'https://sistemacarometro.com.br/carometro-icon-512.png');
  assert.equal(parts[1].parameters[0].text,
    `${content.message_body}\n\nLink: ${content.video_url}`);
});

test('modelo de lembretes permite trocar o link mesmo dentro do domínio do Carômetro',()=>{
  const reminder={...template,name:'carometro_lembretes',
    components:[{type:'HEADER',format:'IMAGE'},
      {type:'BODY',text:'Olá! A equipe do Carômetro tem um lembrete para você: {{1}}. Se precisar de ajuda, responda a esta mensagem.'}]};
  const content={...campaign,video_url:'https://sistemacarometro.com.br/agenda',cover_url:null};
  const parts=componentsFor(reminder,content);
  assert.equal(parts.length,2);
  assert.equal(parts[0].parameters[0].image.link,
    'https://sistemacarometro.com.br/carometro-icon-512.png');
  assert.equal(parts[1].parameters[0].text,
    `${content.message_body}\n\nLink: ${content.video_url}`);
  assert.equal(componentsFor(reminder,{...content,
    message_body:`Veja a agenda: ${content.video_url}`})[1].parameters[0].text,
    `Veja a agenda: ${content.video_url}`);
});

test('novo modelo de novidades aceita link de qualquer domínio no corpo',()=>{
  const novelty={...template,name:'carometro_novidades_livres',
    components:[{type:'HEADER',format:'IMAGE'},
      {type:'BODY',text:'Olá! O Carômetro tem uma novidade para você: {{1}}. Se tiver dúvidas, responda a esta mensagem.'}]};
  const content={...campaign,video_url:'https://youtu.be/2bA3mbJd5Ko',cover_url:null};
  const parts=componentsFor(novelty,content);
  assert.equal(parts.length,2);
  assert.equal(parts[1].parameters[0].text,
    `${content.message_body}\n\nLink: ${content.video_url}`);
});

test('recusa variáveis de modelo que o painel não preenche',()=>{
  const incompatible={...template,components:[{type:'BODY',text:'Olá {{1}}, {{2}}'}]};
  assert.equal(supported(incompatible),false);
  assert.throws(()=>componentsFor(incompatible,campaign),/template_not_compatible/);
});

test('não ignora a capa escolhida quando o modelo não tem imagem',()=>{
  const textOnly={...template,components:template.components.filter(c=>c.type!=='HEADER')};
  assert.throws(()=>componentsFor(textOnly,campaign),/template_has_no_image_header/);
});

test('preenche destinos diferentes em dois botões de URL aprovados',()=>{
  const twoLinks={...template,components:template.components.map(component=>component.type==='BUTTONS'
    ?{...component,buttons:[
      {type:'URL',text:'Comprar',url:'https://sistemacarometro.com.br/{{1}}'},
      {type:'URL',text:'Tutorial',url:'https://sistemacarometro.com.br/ajuda/{{1}}'}
    ]}:component)};
  assert.equal(supported(twoLinks),true);
  const output=componentsFor(twoLinks,campaign,{
    0:'https://sistemacarometro.com.br/planos',
    1:'https://sistemacarometro.com.br/ajuda/frequencia'
  });
  assert.deepEqual(output.slice(-2),[
    {type:'button',sub_type:'url',index:'0',parameters:[{type:'text',text:'planos'}]},
    {type:'button',sub_type:'url',index:'1',parameters:[{type:'text',text:'frequencia'}]}
  ]);
  assert.throws(()=>componentsFor(twoLinks,campaign,{1:'https://outro.example/tutorial'}),/link_does_not_match_template/);
});

test('botão de resposta da campanha encaminha para atendimento no mesmo número',()=>{
  const withHuman={...template,components:template.components.map(component=>component.type==='BUTTONS'
    ?{...component,buttons:[
      {type:'URL',text:'Conhecer',url:'https://sistemacarometro.com.br/{{1}}'},
      {type:'QUICK_REPLY',text:'Falar com atendente'}
    ]}:component)};
  assert.deepEqual(componentsFor(withHuman,campaign).at(-1),{
    type:'button',sub_type:'quick_reply',index:'1',
    parameters:[{type:'payload',payload:'carometro_attendant'}]
  });
});
