/** Matches `required` against a user's permission strings, e.g. `"departments:write"`
 * satisfied by either the exact string or the resource-level wildcard `"departments:*"`. */
export function hasPermission(userPermissions: string[], required: string): boolean {
  const [resource] = required.split(':');
  return userPermissions.includes(required) || userPermissions.includes(`${resource}:*`);
}

export function hasAnyPermission(userPermissions: string[], required: string[]): boolean {
  return required.some(permission => hasPermission(userPermissions, permission));
}
