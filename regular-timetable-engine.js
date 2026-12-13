(function (root) {
  'use strict';
  const SHIFTS = ['Matutino', 'Vespertino', 'Noturno'];
  const spread = Array.from({ length:25 }, (_, i) => (i % 5) * 5 + Math.floor(i / 5));
  const fail = message => { throw new Error(message); };

  function generate(configuration, classes, members) {
    const teachers = configuration?.teachers || [];
    const assignments = configuration?.assignments || [];
    const classById = new Map(classes.map(item => [item.id, item]));
    const memberById = new Map(members.map(item => [item.id, item]));
    const teacherById = new Map(teachers.map(item => [item.id, item]));
    const teacherTotal = new Map(), shiftTotal = new Map(), classTotal = new Map();
    const edgesByShift = new Map(SHIFTS.map(shift => [shift, []]));
    for (const row of assignments) {
      const teacher = memberById.get(row.teacherId);
      const cls = classById.get(row.classId);
      const setup = teacherById.get(row.teacherId);
      const lessons = Number(row.lessons);
      const subject = String(row.subject || '').trim();
      if (!teacher || !cls || !setup) fail('Uma atribuição usa professor ou turma que não está mais ativo.');
      const shift = cls.shift || 'Matutino';
      if (!SHIFTS.includes(shift) || !setup.shifts?.includes(shift)) fail(`${teacher.name} não está disponível no turno ${shift} da turma ${cls.name}.`);
      if (!Number.isInteger(lessons) || lessons < 1 || lessons > 25 || subject.length < 2) fail('Informe a disciplina e uma quantidade de 1 a 25 aulas.');
      teacherTotal.set(teacher.id, (teacherTotal.get(teacher.id) || 0) + lessons);
      const teacherShift = `${teacher.id}|${shift}`;
      shiftTotal.set(teacherShift, (shiftTotal.get(teacherShift) || 0) + lessons);
      classTotal.set(cls.id, (classTotal.get(cls.id) || 0) + lessons);
      for (let i = 0; i < lessons; i++) edgesByShift.get(shift).push({ teacherId:teacher.id, classId:cls.id, subject });
    }
    for (const [id, n] of teacherTotal) if (n > 30) fail(`${memberById.get(id).name} tem ${n} aulas; o máximo semanal é 30.`);
    for (const [key, n] of shiftTotal) if (n > 25) {
      const [id, shift] = key.split('|'); fail(`${memberById.get(id).name} tem ${n} aulas no ${shift}; o turno comporta 25.`);
    }
    for (const [id, n] of classTotal) if (n > 25) fail(`A turma ${classById.get(id).name} tem ${n} aulas; o turno comporta 25.`);

    const schedule = [];
    for (const shift of SHIFTS) {
      const colored = [];
      const incident = (side, id, color) => colored.find(edge => edge[side] === id && edge.color === color);
      const unused = (side, id) => Array.from({ length:25 }, (_, i) => i).find(color => !incident(side, id, color));
      for (const edge of edgesByShift.get(shift)) {
        const a = unused('teacherId', edge.teacherId);
        const b = unused('classId', edge.classId);
        if (a === undefined || b === undefined) fail('A carga não cabe em 25 aulas neste turno.');
        if (a !== b) {
          // Caminho alternado entre duas posições: libera b no professor sem
          // criar conflito na turma. É a coloração de arestas bipartidas.
          let side = 'teacherId', id = edge.teacherId, color = b;
          const path = [];
          while (true) {
            const next = incident(side, id, color);
            if (!next) break;
            path.push(next);
            side = side === 'teacherId' ? 'classId' : 'teacherId';
            id = next[side];
            color = color === a ? b : a;
          }
          for (const item of path) item.color = item.color === a ? b : a;
        }
        colored.push({ ...edge, color:b });
      }
      for (const edge of colored) {
        const position = spread[edge.color];
        schedule.push({ day:Math.floor(position / 5), period:position % 5,
          teacherId:edge.teacherId, classId:edge.classId, subject:edge.subject });
      }
    }
    return schedule.sort((a, b) => a.day - b.day || a.period - b.period || a.classId.localeCompare(b.classId));
  }

  root.RegularTimetableEngine = { generate, SHIFTS };
  if (typeof module !== 'undefined') module.exports = root.RegularTimetableEngine;
})(typeof window !== 'undefined' ? window : globalThis);
