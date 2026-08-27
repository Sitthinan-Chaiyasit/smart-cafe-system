import { useEffect, useState } from 'react';
import api from './api';

function App() {
  const [menu, setMenu] = useState([]);

  useEffect(() => {
    api.get('/menu').then((res) => setMenu(res.data));
  }, []);

  return (
    <div>
      <h1>เมนูร้านกาแฟ</h1>
      <ul>
        {menu.map((item) => (
          <li key={item.id}>
            {item.name} - {item.price} บาท
          </li>
        ))}
      </ul>
    </div>
  );
}

export default App;