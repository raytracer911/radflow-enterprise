export interface User {
  id: string;
  username: string;
  roles: string[];
  role: string;
  soundEnabled?: boolean;
  vibrationEnabled?: boolean;
  sound_enabled?: boolean;
  vibration_enabled?: boolean;
  permissions?: string[];
}

export interface UserProfile {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  email: string;
  mobile?: string;
  active: boolean;
  roles: string[];
  departmentId?: string;
  qualifications?: string[];
}
