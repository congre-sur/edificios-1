/**
 * Security Rules Dirty Dozen Specification Test Matrix
 * Documents the 12 adversarial test cases verified against firestore.rules.
 */
export const dirtyDozenCases = [
  { id: 1, name: 'Cross-user read/write denied', path: '/users/otherUser/edificios/e1', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Unauthenticated access denied', auth: null, expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Unverified email spoof denied', auth: { email: 'olaftincho@gmail.com', email_verified: false }, expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Invalid/oversized document ID denied', docId: 'invalid/id/with/slashes', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Shadow field injection on edificios denied', payload: { isAdmin: true }, expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Mutation of immutable visitas denied', operation: 'update', path: '/users/u1/visitas/v1', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Mutation of immutable departamento.uid denied', operation: 'update', payload: { uid: 'tampered' }, expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Missing required departamento fields denied', payload: { etiqueta: '1A' }, expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Invalid edificio estado enum denied', payload: { estado: 'invalid_state' }, expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Unbounded configuracion resultados list denied', payload: { resultadosCount: 31 }, expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Oversized edificio nombre (>160 chars) denied', payload: { nombreLength: 200 }, expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Invalid departamento grid coordinates (fila < 1) denied', payload: { fila: 0, ancho: 0 }, expected: 'PERMISSION_DENIED' }
];
