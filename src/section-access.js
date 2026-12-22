// Documents is both a protected folder tree and an index of files owned
// elsewhere. Project attachments keep their project's access rules.
function protectedRecords(records) {
  const byId = new Map(records.map(row => [row.id, row]));
  const areas = new Map();
  for (const row of records) {
    if (areas.has(row.id)) continue;
    const visited = new Set();
    let current = row;
    let area = '';
    while (current && !visited.has(current.id)) {
      if (areas.has(current.id)) {
        area = areas.get(current.id);
        break;
      }
      visited.add(current.id);
      if (current.area === 'archive' || current.type === 'folder') {
        area = 'archive';
        break;
      }
      current = byId.get(current.parentId);
    }
    for (const id of visited) areas.set(id,area);
  }
  return areas;
}

export function sectionState(raw, route, revealed) {
  const areas = protectedRecords(raw.records);
  let required = '';
  if (route.name === 'archive') required = 'archive';
  if (route.name === 'area' && route.id==='archive') required = 'archive';
  if (['area','record','canvas'].includes(route.name)) required ||= areas.get(route.id) || '';

  if (required === 'archive' || revealed) return {required, data:raw};

  const allowed = id => !areas.get(id) || areas.get(id) === required;
  const records = raw.records.filter(r => allowed(r.id));
  const files = raw.files.filter(f => allowed(f.recordId));
  const deletedFiles = raw.deletedFiles.filter(f => allowed(f.recordId));
  const conflicts = raw.conflicts.filter(c => allowed(c.recordId) &&
    ![c.remote,c.local].some(r => r?.area==='archive' || r?.type==='folder' || !allowed(r?.parentId)));

  const hidden = raw.records.filter(r => !allowed(r.id));
  const hasHidden = {
    devices: hidden.length > 0,
    trash: deletedFiles.length < raw.deletedFiles.length || hidden.some(r => r.deletedAt),
    settings: conflicts.length < raw.conflicts.length,
    canvas: hidden.some(r => !r.deletedAt && r.type === 'project' && r.fields?.sourceCanvasId === route.id),
    canvases: hidden.some(r => !r.deletedAt && r.type === 'canvas'),
    area: route.id === 'calendar' && hidden.some(r => !r.deletedAt && (r.due || r.type === 'task')),
    memory: !!route.q && hidden.length > 0,
    search: !!route.q && hidden.length > 0
  };
  return {
    required,
    data:{
      ...raw, records, files, deletedFiles, conflicts,
      protectedHidden:!!hasHidden[route.name]
    }
  };
}

// Automatic recovery can run without a password. Do not send protected
// documents, previous versions, conflicts or their file bodies to that view.
export function unlockedSnapshot(snapshot) {
  const {data}=sectionState({...snapshot,conflicts:snapshot.conflicts||[],deletedFiles:[]},{name:'home'},false);
  const ids=new Set(data.records.map(r=>r.id));
  const revisions=(snapshot.revisions||[]).filter(r=>ids.has(r.recordId)&&r.area!=='archive'&&r.type!=='folder'&&(!r.parentId||ids.has(r.parentId)));
  const files=data.files.filter(f=>ids.has(f.recordId));
  const deferred=data.records.length!==snapshot.records.length||files.length!==snapshot.files.length||
    revisions.length!==(snapshot.revisions||[]).length||data.conflicts.length!==(snapshot.conflicts||[]).length;
  return {deferred,snapshot:{format:snapshot.format,schema:snapshot.schema,createdAt:snapshot.createdAt,
    deviceId:snapshot.deviceId,mode:snapshot.mode,records:data.records,files,revisions,conflicts:data.conflicts,
    settings:deferred?[]:snapshot.settings,tombstones:snapshot.tombstones}};
}

// The second recovery step must never import the ordinary records again.
// A user may already have edited them or resolved a conflict since startup.
export function protectedSnapshot(snapshot) {
  const {snapshot:open}=unlockedSnapshot(snapshot);
  const rest={...snapshot,settings:[],tombstones:[]};
  for(const name of ['records','files','revisions','conflicts']) {
    const visible=new Set(open[name]);
    rest[name]=(snapshot[name]||[]).filter(item=>!visible.has(item));
  }
  return rest;
}
