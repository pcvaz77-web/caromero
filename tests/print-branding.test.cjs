const {test} = require('node:test');
const assert = require('node:assert/strict');
const branding = require('../print-branding.js');

const schoolLogo = 'data:image/png;base64,AAAA';
const stateLogo = 'data:image/jpeg;base64,BBBB';

test('usa logos do Meu CEPI ou das provas da escola regular', async () => {
  const db = rows => ({from:table => ({select:() => ({eq:() => ({maybeSingle:async() => ({data:rows[table] || null,error:null})})})})});
  assert.deepEqual(await branding.load(db({cepi_exam_headers:{school_logo_data:schoolLogo,state_logo_data:stateLogo,state_name:'Goiás',department_name:'SEDUC',school_name:'Escola A'}}),'school-1'),
    {school_logo_data:schoolLogo,state_logo_data:stateLogo,state_name:'Goiás',department_name:'SEDUC',school_name:'Escola A'});
  assert.deepEqual(await branding.load(db({class_exam_headers:{school_logo_data:schoolLogo,state_logo_data:stateLogo,state_name:'Goiás',department_name:'SEDUC',school_name:'Escola B'}}),'school-2'),
    {school_logo_data:schoolLogo,state_logo_data:stateLogo,state_name:'Goiás',department_name:'SEDUC',school_name:'Escola B'});
});

test('desenha cabeçalho completo com nome configurado e título da ficha', () => {
  const calls = [];
  const doc = {
    getImageProperties:() => ({width:100,height:50,fileType:'PNG'}), addImage:() => {},
    setTextColor(){},setFont(){},setFontSize(){},setDrawColor(){},
    splitTextToSize:value => [value],
    text:(value,_x,y) => calls.push({value,y}),
    line:(_x,y) => calls.push({line:y})
  };
  const bodyTop = branding.drawPdfHeader(doc,{school_logo_data:schoolLogo,state_logo_data:stateLogo,state_name:'Estado de Goiás',department_name:'SEDUC',school_name:'Escola Configurada'},{pageWidth:210,title:'Ficha individual de atendimento de tutoria',fallbackSchoolName:'Escola Antiga'});
  assert.deepEqual(calls.filter(call => call.value).map(call => call.value[0]),['Estado de Goiás','SEDUC','Escola Configurada','Ficha individual de atendimento de tutoria']);
  assert.ok(bodyTop > calls.find(call => call.line).line);
});

test('posiciona escola à esquerda e estado à direita no PDF', () => {
  const images = [];
  const doc = {
    getImageProperties:() => ({width:100,height:50,fileType:'PNG'}),
    addImage:(data,format,x,y,width,height) => images.push({data,x,y,width,height})
  };
  branding.drawPdf(doc,{school_logo_data:schoolLogo,state_logo_data:stateLogo},{pageWidth:210,left:15,right:15,top:8,width:25,height:22});
  assert.equal(images.length,2);
  assert.deepEqual(images.map(item => item.x),[15,170]);
  assert.ok(images.every(item => item.y === 8 && item.width === 25 && item.height === 12.5));
  assert.doesNotMatch(branding.markup({school_logo_data:'javascript:alert(1)'}),/javascript:/);
});
