// Demo mode: made-up answers in the shape of Microsoft Graph. The rules run on them like on real data, nothing is sent.
const ago = (hours) => new Date(Date.now() - hours * 36e5).toISOString();
const user = (n) => `student${n}@contoso.com`;
const target = (type, groupId) => ({ target: { '@odata.type': `#microsoft.graph.${type}AssignmentTarget`, ...(groupId ? { groupId } : {}) } });

const devices = () => Array.from({ length: 6 }, (_, i) => ({ id: 'dev' + (i + 1), deviceName: `PC-STUDENT${i + 1}`, azureADDeviceId: 'entra' + (i + 1), userPrincipalName: user(i + 1), operatingSystem: 'Windows',
  complianceState: i === 3 ? 'noncompliant' : 'compliant', isEncrypted: i !== 3, freeStorageSpaceInBytes: 6e10, lastSyncDateTime: ago(1), enrolledDateTime: ago(400) }));
const event = (id, hours, who, activityType, displayName, resourceId) => ({ id: 'demo-' + id, activityDateTime: ago(hours), activityType, activityResult: 'Success', actor: { userPrincipalName: who }, resources: [{ displayName, resourceId }] });
const member = (n) => ({ '@odata.type': '#microsoft.graph.device', id: 'member' + n, deviceId: 'entra' + n, displayName: `PC-STUDENT${n}` });

const ANSWERS = {
  'deviceManagement/managedDevices': devices,
  'deviceManagement/auditEvents': () => [
    event(1, 0.2, user(2), 'wipe ManagedDevice', 'wipe', 'dev5'),
    event(2, 0.4, user(3), 'wipe ManagedDevice', 'wipe', 'dev3'),
    event(3, 0.7, user(1), 'Delete DeviceManagementConfigurationPolicy', 'student6-Edge', 'pol6'),
    event(4, 1.1, 'admin@contoso.com', 'Create RoleAssignment', 'Help desk', 'role1'),
    event(5, 1.5, user(4), 'Patch DeviceManagementConfigurationPolicy', 'student4-Defender', 'pol4')],
  'deviceManagement/deviceConfigurations': () => [{ '@odata.type': '#microsoft.graph.windowsUpdateForBusinessConfiguration', id: 'ring1', displayName: 'student1-Ring', assignments: [target('group', 'g2')] }],
  'deviceManagement/configurationPolicies': () => [{ id: 'pol4', name: 'student4-Defender', assignments: [target('allDevices')] }],
  'deviceAppManagement/mobileApps': () => [{ id: 'app1', displayName: '7-Zip', assignments: [target('allLicensedUsers')] }],
  groups: () => [{ id: 'g1', displayName: 'Student1Devices' }, { id: 'g2', displayName: 'Student2Devices' }],
  'auditLogs/directoryAudits': () => [{ activityDateTime: ago(0.5), initiatedBy: { user: { userPrincipalName: user(1) } }, targetResources: [{ id: 'member6', group: 'g1' }] }],
  'deviceAppManagement/vppTokens': () => [{ id: 'vpp1', displayName: 'Contoso iPads', state: 'valid', lastSyncStatus: 'completed', lastSyncDateTime: ago(5), expirationDateTime: ago(-300) }],
  'deviceManagement/operationApprovalRequests': () => [{ id: 'req1', status: 'needsApproval', payloadOperation: 'Create', payloadName: 'Set-Wallpaper', requestDateTime: ago(0.3), requestJustification: 'New branding', requestor: { user: { Upn: user(6) } } }]
};
export function demoGraph(path, options = {}) {
  const key = path.split('?')[0];
  if (key === '$batch') return { responses: JSON.parse(options.body).requests.map((r) => ({ id: r.id, status: 200, body: { value: r.url.includes('/g1/') ? [member(1), member(6)] : [member(2)] } })) };
  if (key === 'deviceManagement/applePushNotificationCertificate') return { id: 'apns', appleIdentifier: 'mdm@contoso.com', expirationDateTime: ago(-16.5 * 24) };
  if (key === 'deviceManagement/androidManagedStoreAccountEnterpriseSettings') return { id: 'play', bindStatus: 'notBound' };
  if (key === 'deviceManagement/windowsAutopilotSettings') return { id: 'autopilot', syncStatus: 'completed', lastSyncDateTime: ago(3) };
  return { value: ANSWERS[key] ? ANSWERS[key]() : [] };
}
