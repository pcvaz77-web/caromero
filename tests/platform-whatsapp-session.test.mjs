import test from 'node:test';
import assert from 'node:assert/strict';
import {gupshupSessionMessage,recentSessionRecipients,sessionContent,sessionMessage,sessionWindowMs}
  from '../supabase/functions/platform-whatsapp-campaign/session.ts';

const campaign={id:'test',message_body:'Lembrete: reunião amanhã às 9h.',video_url:null,
  cover_url:null,target_roles:['teacher'],target_school_id:null,status:'draft'};

test('texto livre inclui só destinatários com entrada recente, com margem de segurança',()=>{
  const now=Date.parse('2026-12-13T15:00:00Z');
  const recipients=[{phone:'+5511111111111'},{phone:'+5522222222222'},
    {phone:'+5533333333333'}];
  const events=[
    {sender_e164:recipients[0].phone,created_at:new Date(now-60*60*1000).toISOString()},
    {sender_e164:recipients[1].phone,created_at:new Date(now-24*60*60*1000).toISOString()},
    {sender_e164:recipients[2].phone,created_at:new Date(now+1000).toISOString()}
  ];
  assert.deepEqual(recentSessionRecipients(recipients,events,now),[recipients[0]]);
});

test('texto livre preserva a mensagem digitada sem frase de modelo',()=>{
  assert.equal(sessionWindowMs,23*60*60*1000);
  assert.deepEqual(sessionContent(campaign),{text:campaign.message_body,cover:null});
  assert.deepEqual(sessionMessage(campaign,'5561996812514'),{
    messaging_product:'whatsapp',to:'5561996812514',type:'text',
    text:{body:campaign.message_body}
  });
  const form=gupshupSessionMessage(campaign,'+5561996812514','556198971069','Carometro');
  assert.equal(form.get('destination'),'5561996812514');
  assert.deepEqual(JSON.parse(form.get('message')),{type:'text',text:campaign.message_body});
});

test('texto livre inclui link opcional sem duplicá-lo',()=>{
  const link='https://youtu.be/2bA3mbJd5Ko';
  assert.equal(sessionContent({...campaign,video_url:link}).text,
    `${campaign.message_body}\n\nLink: ${link}`);
  assert.equal(sessionContent({...campaign,message_body:`Veja ${link}`,video_url:link}).text,
    `Veja ${link}`);
  assert.throws(()=>sessionContent({...campaign,video_url:'http://inseguro.example'}),
    /invalid_link/);
});

test('capa de lembrete acompanha o texto em uma mensagem de imagem',()=>{
  const withCover={...campaign,cover_url:'https://sistemacarometro.com.br/carometro-lembrete.png'};
  assert.deepEqual(sessionMessage(withCover,'5561996812514').image,{
    link:withCover.cover_url,caption:campaign.message_body
  });
  const form=gupshupSessionMessage(withCover,'+5561996812514','556198971069','Carometro');
  assert.deepEqual(JSON.parse(form.get('message')),{type:'image',originalUrl:withCover.cover_url,
    previewUrl:withCover.cover_url,caption:campaign.message_body});
  assert.throws(()=>sessionContent({...withCover,message_body:'x'.repeat(1001)}),
    /session_message_length/);
});
