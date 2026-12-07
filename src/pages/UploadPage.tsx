import { Navigate } from 'react-router-dom';

export default function UploadPage() {
  return <Navigate to="/profile?action=create" replace />;
}
