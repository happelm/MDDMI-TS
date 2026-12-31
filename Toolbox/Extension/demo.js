// Demo mode: made-up answers in the shape of Microsoft Graph. The rules run on them like on real data, nothing is sent.
const ago = (hours) => new Date(Date.now() - hours * 36e5).toISOString();
const user = (n) => `student${n}@contoso.com`;
const target = (type, groupId) => ({ target: { '@odata.type': `#microsoft.graph.${type}AssignmentTarget`, ...(groupId ? { groupId } : {}) } });

const devices = () => Array.from({ length: 6 }, (_, i) => ({ id: 'dev' + (i + 1), deviceName: `PC-STUDENT${i + 1}`, azureADDeviceId: 'entra' + (i + 1), userPrincipalName: user(i + 1), operatingSystem: 'Windows',
  complianceState: i === 3 ? 'noncompliant' : 'compliant', isEncrypted: i !== 3, freeStorageSpaceInBytes: 6e10, lastSyncDateTime: ago(1), enrolledDateTime: ago(400) }));
const event = (id, hours, who, activityType, displayName, resourceId) => ({ id: 'demo-' + id, activityDateTime: ago(hours), activityType, activityResult: 'Success', actor: { userPrincipalName: who }, resources: [{ displayName, resourceId }] });
const assigned = (id, hours, who, displayName, resourceId, type, kind = 'DeviceManagementConfigurationPolicy') => { const e = event(id, hours, who, `Create ${kind}Assignment`, displayName, resourceId); e.resources.push({ modifiedProperties: [{ displayName: 'Target.Type', newValue: type + 'AssignmentTarget' }, { displayName: 'Target.GroupId', newValue: type === 'Group' ? 'g1' : '<null>' }] }); return e; };
const member = (n) => ({ '@odata.type': '#microsoft.graph.device', id: 'member' + n, deviceId: 'entra' + n, displayName: `PC-STUDENT${n}` });

// Report answer of Intune: column names and rows
const table = (Columns, ...Values) => ({ TotalRowCount: Values.length, Schema: Columns.split(' ').map((Column) => ({ Column })), Values });
const APP = 'ApplicationId DisplayName FailedDeviceCount', APP_DEVICE = 'DeviceId DeviceName UserPrincipalName InstallState HexErrorCode AppInstallStateDetails_loc LastModifiedDateTime';
const POLICY = 'PolicyId PolicyName UnifiedPolicyType_loc NumberOfNonCompliantOrErrorDevices NumberOfConflictDevices', POLICY_DEVICE = 'IntuneDeviceId DeviceName UPN ReportStatus PspdpuLastModifiedTimeUtc UserId';
const failed = (n, code, why, hours) => ['dev' + n, `PC-STUDENT${n}`, user(n), 2, code, why, ago(hours)];
const REPORTS = {
  getFailedMobileAppsReport: () => table(APP, ['app-citrix', 'Citrix Workspace', 5], ['app-vlc', 'VLC', 1], ['app-ok', 'Company Portal', 0]),
  'app-citrix': () => table(APP_DEVICE, ...[1, 2, 3, 5, 6].map((n) => failed(n, '0x87D30006', 'Invalid detection rule or unable to parse detection rule.', n))),
  'app-vlc': () => table(APP_DEVICE, failed(4, '0x87D30017', 'The application is not available in the store region for this device.', 75)),
  getConfigurationPolicyNonComplianceSummaryReport: () => table(POLICY, ['pol-edge', 'Win Edge Baseline', 'Device restrictions', 0, 2], ['pol-home', 'Win Edge Homepage', 'Device restrictions', 0, 2], ['pol-vpn', 'iOS VPN', 'VPN', 1, 0]),
  'pol-edge': () => table(POLICY_DEVICE, ...[2, 3].map((n) => ['dev' + n, `PC-STUDENT${n}`, user(n), 'Conflict', ago(3), 'u' + n])),
  'pol-home': () => table(POLICY_DEVICE, ...[2, 3].map((n) => ['dev' + n, `PC-STUDENT${n}`, user(n), 'Conflict', ago(3), 'u' + n])),
  setting: () => table('SettingInstanceId LocalizedSettingName SettingStatus SettingInstancePath', ['set1', 'edgeHomepageUrls', 6, '']),
  'pol-vpn': () => table(POLICY_DEVICE, ['ios1', 'iPhone of student6', user(6), 'Error', ago(130)]),
  getCompliancePolicyNonComplianceSummaryReport: () => table(POLICY, ['com-win', 'Win Compliance', 'Unknown', 1, 0]),
  'com-win': () => table(POLICY_DEVICE, ['dev4', 'PC-STUDENT4', user(4), 'Noncompliant', ago(50)]),
  getUnhealthyDefenderAgentsReport: () => table('DeviceId DeviceState DeviceState_loc MalwareProtectionEnabled RealTimeProtectionEnabled SignatureUpdateOverdue LastReportedDateTime', ['dev4', 0, 'Clean', true, false, false, ago(6)])
};

const ANSWERS = {
  'deviceManagement/autopilotEvents': () => [{ id: 'ap1', deviceId: 'dev6', managedDeviceName: 'PC-STUDENT6', userPrincipalName: user(6), deploymentState: 'failure', deviceSetupStatus: 'success', accountSetupStatus: 'failure', deploymentEndDateTime: ago(9), windows10EnrollmentCompletionPageConfigurationDisplayName: 'ESP Standard' }],
  'deviceManagement/deviceHealthScripts': () => [{ id: 'rem1', displayName: 'BIOS update', runSummary: { issueReoccurredDeviceCount: 2, lastScriptRunDateTime: ago(480) } }],
  'deviceManagement/remoteActionAudits': () => [{ id: 'act1', action: 'factoryReset', actionState: 'pending', managedDeviceId: 'dev5', initiatedByUserPrincipalName: 'admin@contoso.com', requestDateTime: ago(55) }],
  'directory/deviceLocalCredentials': () => [{ id: 'entra1', refreshDateTime: ago(240) }],
  'informationProtection/bitlocker/recoveryKeys': () => [1, 3, 5, 6].map((n) => ({ id: 'key' + n, deviceId: 'entra' + n })),
  'deviceManagement/managedDevices': devices,
  'deviceManagement/auditEvents': () => [
    event(6, 8, 'alex@contoso.com', 'Patch MobileApp', 'Citrix Workspace', 'app-citrix'),
    event(7, 5, 'sam@contoso.com', 'Create DeviceManagementConfigurationPolicyAssignment', 'Win Edge Homepage', 'pol-home'),
    // Patterns over several entries
    ...[0, 1, 2, 3, 4, 5].map((n) => event('sync' + n, 3 + n / 20, 'sam@contoso.com', 'syncDevice ManagedDevice', 'syncDevice', 'dev4')),
    event(10, 6.2, 'alex@contoso.com', 'Create DeviceManagementConfigurationPolicy', 'Win Power Settings', 'pol-power'), assigned(11, 6.1, 'alex@contoso.com', 'Win Power Settings', 'pol-power', 'AllDevices'),
    event(12, 30, 'sam@contoso.com', 'Create DeviceConfiguration', 'Broad Ring', 'ring-broad'),
    event(13, 11, 'alex@contoso.com', 'Create DeviceManagementConfigurationPolicy', 'Win USB Block', 'pol-usb'), assigned(14, 10.9, 'alex@contoso.com', 'Win USB Block', 'pol-usb', 'Group'), event(15, 10.2, 'alex@contoso.com', 'Delete DeviceManagementConfigurationPolicy', 'Win USB Block', 'pol-usb'),
    event(16, 4, 'alex@contoso.com', 'Patch DeviceManagementConfigurationPolicy', 'Win Firewall', 'pol-fw'), event(17, 3.6, 'sam@contoso.com', 'Patch DeviceManagementConfigurationPolicy', 'Win Firewall', 'pol-fw'),
    event(1, 0.2, user(2), 'wipe ManagedDevice', 'wipe', 'dev5'),
    event(2, 0.4, user(3), 'wipe ManagedDevice', 'wipe', 'dev3'),
    event(3, 0.7, user(1), 'Delete DeviceManagementConfigurationPolicy', 'student6-Edge', 'pol6'),
    event(4, 1.1, 'admin@contoso.com', 'Create RoleAssignment', 'Help desk', 'role1'),
    event(5, 1.5, user(4), 'Patch DeviceManagementConfigurationPolicy', 'student4-Defender', 'pol4')],
  'deviceManagement/deviceConfigurations': () => [{ '@odata.type': '#microsoft.graph.windowsUpdateForBusinessConfiguration', id: 'ring1', displayName: 'student1-Ring', assignments: [target('group', 'g2')] }],
  'deviceManagement/deviceConfigurations/pol-edge': () => ({ id: 'pol-edge', edgeHomepageUrls: ['https://intranet.contoso.com'] }),
  'deviceManagement/deviceConfigurations/pol-home': () => ({ id: 'pol-home', edgeHomepageUrls: ['https://www.contoso.com'] }),
  'deviceManagement/configurationPolicies': () => [{ id: 'pol4', name: 'student4-Defender', assignments: [target('allDevices')] }],
  'deviceAppManagement/mobileApps': () => [{ id: 'app1', displayName: '7-Zip', assignments: [target('allLicensedUsers')] }],
  groups: () => [{ id: 'g1', displayName: 'Student1Devices' }, { id: 'g2', displayName: 'Student2Devices' }],
  'auditLogs/directoryAudits': () => [{ activityDateTime: ago(0.5), initiatedBy: { user: { userPrincipalName: user(1) } }, targetResources: [{ id: 'member6', group: 'g1' }] }],
  'deviceAppManagement/vppTokens': () => [{ id: 'vpp1', displayName: 'Contoso iPads', state: 'valid', lastSyncStatus: 'completed', lastSyncDateTime: ago(5), expirationDateTime: ago(-300) }],
  'deviceManagement/operationApprovalRequests': () => [{ id: 'req1', status: 'needsApproval', payloadOperation: 'Create', payloadName: 'Set-Wallpaper', requestDateTime: ago(0.3), requestJustification: 'New branding', requestor: { user: { Upn: user(6) } } }],
  'deviceManagement/elevationRequests': () => [{ id: 'epm1', status: 'pending', requestCreatedDateTime: ago(0.4), requestedByUserPrincipalName: user(3), requestJustification: 'Printer driver', applicationDetail: { fileName: 'setup.exe' } }],
  'deviceAppManagement/deviceAppManagementTasks': () => [{ id: 'task1', status: 'pending', priority: 'high', displayName: 'Update 7-Zip', createdDateTime: ago(3), dueDateTime: ago(-14 * 24), managedDeviceCount: 4 }]
};
const run = (n) => ({ id: 'run' + n, detectionState: 'fail', remediationState: 'remediationFailed', postRemediationDetectionScriptOutput: 'BIOS version 1.35 is too old', lastStateUpdateDateTime: ago(480), managedDevice: { id: 'dev' + n, deviceName: `PC-STUDENT${n}`, userPrincipalName: user(n) } });
function inBatch(r) {
  if (/getConfigurationSetting/.test(r.url)) return REPORTS.setting();
  if (r.body) return REPORTS[/'(.+)'/.exec(r.body.filter)[1]]();
  if (r.url.includes('deviceRunStates')) return { value: [run(1), run(3)] };
  return { value: r.url.includes('/g1/') ? [member(1), member(6)] : [member(2)] };
}
export function demoGraph(path, options = {}) {
  const key = path.split('?')[0];
  if (key.startsWith('deviceManagement/reports/')) return REPORTS[key.slice(25)] ? REPORTS[key.slice(25)]() : table('PolicyId');
  if (key === '$batch') return { responses: JSON.parse(options.body).requests.map((r) => ({ id: r.id, status: 200, body: inBatch(r) })) };
  if (key === 'deviceManagement/applePushNotificationCertificate') return { id: 'apns', appleIdentifier: 'mdm@contoso.com', expirationDateTime: ago(-16.5 * 24) };
  if (key === 'deviceManagement/androidManagedStoreAccountEnterpriseSettings') return { id: 'play', bindStatus: 'notBound' };
  if (key === 'deviceManagement/windowsAutopilotSettings') return { id: 'autopilot', syncStatus: 'completed', lastSyncDateTime: ago(3) };
  if (key.startsWith('deviceManagement/deviceConfigurations/')) return ANSWERS[key]();
  return { value: ANSWERS[key] ? ANSWERS[key]() : [] };
}
