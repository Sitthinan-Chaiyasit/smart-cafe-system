import { useCallback, useEffect, useState } from 'react';
import api, { socket } from './api';
import './App.css';

function App() {
  // State variables
  const [menu, setMenu] = useState([]);
  const [cart, setCart] = useState([]);
  const [orders, setOrders] = useState([]);
  const [activeRole, setActiveRole] = useState('customer'); // customer | barista | admin
  const [activeCategory, setActiveCategory] = useState('ทั้งหมด');
  const [searchQuery, setSearchQuery] = useState('');
  const [user, setUser] = useState(null);

  // Customization Modal State
  const [selectedItem, setSelectedItem] = useState(null);
  const [customTemp, setCustomTemp] = useState('เย็น'); // ร้อน | เย็น | ปั่น
  const [customSweet, setCustomSweet] = useState('100%'); // 0% | 25% | 50% | 100%
  const [customToppings, setCustomToppings] = useState([]); // Array of {name, price}
  const [customNotes, setCustomNotes] = useState('');
  const [customQty, setCustomQty] = useState(1);

  // Payment Modal State
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentOrder, setPaymentOrder] = useState(null);
  const [qrCodeUrl, setQrCodeUrl] = useState('');

  // Admin Form State
  const [adminName, setAdminName] = useState('');
  const [adminPrice, setAdminPrice] = useState('');
  const [adminCategory, setAdminCategory] = useState('กาแฟ');
  const [editingMenuId, setEditingMenuId] = useState(null);

  // Categories list
  const categories = ['ทั้งหมด', 'กาแฟ', 'ชา', 'เบเกอรี', 'ของหวาน', 'อื่นๆ'];
  const toppingOptions = [
    { name: 'เพิ่มช็อตเอสเพรสโซ่', price: 15 },
    { name: 'เพิ่มไข่มุก', price: 10 },
    { name: 'วิปครีม', price: 15 },
    { name: 'ซอสคาราเมล', price: 10 }
  ];

  // Load Menu and Orders
  const loadData = useCallback(() => {
    api.get('/menu').then((res) => {
      setMenu(res.data);
    });

    api.get('/orders').then((res) => {
      setOrders(res.data);
    });
  }, []);

  useEffect(() => {
    // Setup user session (auto register/login default customer)
    const initUser = async () => {
      const defaultCreds = { email: 'customer@smartcafe.com', password: 'password123' };
      try {
        const res = await api.post('/auth/login', defaultCreds);
        localStorage.setItem('smart-cafe-token', res.data.token);
        setUser(res.data.user);
        loadData();
      } catch {
        try {
          // If login fails, try to register
          await api.post('/auth/register', {
            name: 'สมชาย ใจดี',
            email: defaultCreds.email,
            password: defaultCreds.password
          });
          const res = await api.post('/auth/login', defaultCreds);
          localStorage.setItem('smart-cafe-token', res.data.token);
          setUser(res.data.user);
          loadData();
        } catch (regErr) {
          console.error('Cannot initialize default user session', regErr);
        }
      }
    };
    initUser();

    // Setup Socket.io listeners for real-time updates
    socket.connect();
    socket.on('orderStatusChanged', (updatedOrder) => {
      setOrders((prevOrders) => {
        const exists = prevOrders.some((o) => o.id === updatedOrder.id);
        if (exists) {
          return prevOrders.map((o) => (o.id === updatedOrder.id ? updatedOrder : o));
        } else {
          return [updatedOrder, ...prevOrders];
        }
      });
    });

    return () => {
      socket.off('orderStatusChanged');
    };
  }, [loadData]);



  // Helper to map category to emoji
  const getCategoryEmoji = (cat) => {
    switch (cat) {
      case 'กาแฟ': return '☕';
      case 'ชา': return '🍵';
      case 'เบเกอรี': return '🥐';
      case 'ของหวาน': return '🍰';
      default: return '🥤';
    }
  };

  // Filter and Search Menu Items
  const filteredMenu = menu.filter((item) => {
    const matchesCategory = activeCategory === 'ทั้งหมด' || item.category === activeCategory;
    const matchesSearch = item.name.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  // Add Item to Cart (opens customization modal)
  const handleOpenCustomize = (item) => {
    setSelectedItem(item);
    setCustomTemp(item.category === 'กาแฟ' || item.category === 'ชา' ? 'เย็น' : '');
    setCustomSweet('100%');
    setCustomToppings([]);
    setCustomNotes('');
    setCustomQty(1);
  };

  const handleToggleTopping = (topping) => {
    if (customToppings.some((t) => t.name === topping.name)) {
      setCustomToppings(customToppings.filter((t) => t.name !== topping.name));
    } else {
      setCustomToppings([...customToppings, topping]);
    }
  };

  // Calculate Single Customized Item Price
  const getSingleItemPrice = () => {
    if (!selectedItem) return 0;
    const toppingCost = customToppings.reduce((sum, t) => sum + t.price, 0);
    let tempCost = 0;
    if (customTemp === 'ปั่น') tempCost = 10; // Extra charge for blended
    return selectedItem.price + toppingCost + tempCost;
  };

  const handleAddToCart = () => {
    const singlePrice = getSingleItemPrice();
    const cartItem = {
      id: Date.now(), // unique client id
      menuItemId: selectedItem.id,
      name: selectedItem.name,
      category: selectedItem.category,
      price: singlePrice,
      quantity: customQty,
      customization: [
        customTemp,
        `หวาน ${customSweet}`,
        ...customToppings.map((t) => t.name),
        customNotes ? `โน้ต: ${customNotes}` : ''
      ].filter(Boolean).join(', ')
    };

    setCart([...cart, cartItem]);
    setSelectedItem(null); // Close modal
  };

  const handleRemoveFromCart = (id) => {
    setCart(cart.filter((item) => item.id !== id));
  };

  // Calculate totals
  const getSubtotal = () => cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const getVat = () => Math.round(getSubtotal() * 0.07);
  const getGrandTotal = () => getSubtotal() + getVat();

  // Create Order and checkout
  const handleCheckout = async () => {
    if (cart.length === 0) return;
    if (!user) {
      alert('กำลังเตรียมเซสชันผู้ใช้ กรุณารอสักครู่...');
      return;
    }

    const orderPayload = {
      userId: user.id,
      totalPrice: getGrandTotal(),
      items: cart.map((item) => ({
        menuItemId: item.menuItemId,
        quantity: item.quantity,
        customization: item.customization
      }))
    };

    try {
      // 1. Create order
      const res = await api.post('/orders', orderPayload);
      const createdOrder = res.data;
      setPaymentOrder(createdOrder);
      setCart([]); // Clear cart

      try {
        const qrRes = await api.post(`/orders/${createdOrder.id}/pay/qr`);
        setQrCodeUrl(qrRes.data.qrCodeUrl);
        setShowPaymentModal(true);
      } catch (paymentError) {
        console.error(paymentError);
        alert('สร้างออเดอร์แล้ว แต่ยังสร้าง QR ชำระเงินไม่ได้ กรุณาตรวจสอบ OPN_SECRET_KEY');
      }
    } catch (err) {
      console.error(err);
      alert('เกิดข้อผิดพลาดในการสร้างออเดอร์');
    }
  };

  // Payment status is finalized by the payment provider webhook.
  const handleConfirmPayment = async () => {
    if (!paymentOrder) return;
    try {
      const res = await api.get(`/orders/${paymentOrder.id}/pay/status`);
      if (res.data.status !== 'PAID') {
        alert('ยังไม่พบการยืนยันการชำระเงินจากผู้ให้บริการ');
        return;
      }
      setShowPaymentModal(false);
      setPaymentOrder(null);
      loadData();
    } catch (err) {
      console.error(err);
      alert('เกิดข้อผิดพลาดในการยืนยันชำระเงิน');
    }
  };

  // Barista: Update order status
  const handleUpdateOrderStatus = async (orderId, newStatus) => {
    try {
      await api.patch(`/orders/${orderId}/status`, { status: newStatus });
      loadData();
    } catch (err) {
      console.error(err);
      alert('ไม่สามารถอัปเดตสถานะออเดอร์ได้');
    }
  };

  // Admin: Create Menu Item
  const handleAddMenuItem = async (e) => {
    e.preventDefault();
    if (!adminName || !adminPrice) return;
    try {
      const menuData = {
        name: adminName,
        price: parseFloat(adminPrice),
        category: adminCategory
      };
      if (editingMenuId) {
        await api.put(`/menu/${editingMenuId}`, menuData);
      } else {
        await api.post('/menu', menuData);
      }
      setAdminName('');
      setAdminPrice('');
      setEditingMenuId(null);
      loadData();
    } catch (err) {
      console.error(err);
      alert(editingMenuId ? 'เกิดข้อผิดพลาดในการแก้ไขเมนู' : 'เกิดข้อผิดพลาดในการเพิ่มเมนู');
    }
  };

  const handleEditMenuItem = (item) => {
    setEditingMenuId(item.id);
    setAdminName(item.name);
    setAdminPrice(String(item.price));
    setAdminCategory(item.category);
  };

  const handleCancelEdit = () => {
    setEditingMenuId(null);
    setAdminName('');
    setAdminPrice('');
    setAdminCategory('กาแฟ');
  };

  const handleToggleAvailability = async (item) => {
    try {
      await api.patch(`/menu/${item.id}/availability`, { isAvailable: !item.isAvailable });
      loadData();
    } catch (err) {
      console.error(err);
      alert('ไม่สามารถเปลี่ยนสถานะเมนูได้');
    }
  };

  const handleDeleteMenuItem = async (item) => {
    if (!window.confirm(`ต้องการลบเมนู ${item.name} หรือไม่?`)) return;
    try {
      await api.delete(`/menu/${item.id}`);
      if (editingMenuId === item.id) handleCancelEdit();
      loadData();
    } catch (err) {
      console.error(err);
      alert('ไม่สามารถลบเมนูได้');
    }
  };

  return (
    <div className="app-container">
      {/* Header and Navbar */}
      <header className="app-header">
        <div className="navbar">
          <div className="logo-section">
            <span className="logo-icon">☕</span>
            <div>
              <h1>Smart Cafe</h1>
              <span>ระบบสั่งอาหารและเครื่องดื่มอัจฉริยะ</span>
            </div>
          </div>

          <div className="role-selector">
            <button
              className={`role-btn ${activeRole === 'customer' ? 'active' : ''}`}
              onClick={() => setActiveRole('customer')}
            >
              🧑‍💻 สั่งกาแฟ (Customer)
            </button>
            <button
              className={`role-btn ${activeRole === 'barista' ? 'active' : ''}`}
              onClick={() => setActiveRole('barista')}
              disabled={!['BARISTA', 'ADMIN'].includes(user?.role)}
            >
              ☕ บาริสต้า (Barista)
              {orders.filter((o) => o.status === 'PAID' || o.status === 'PREPARING').length > 0 && (
                <span className="live-badge" style={{ padding: '2px 6px', fontSize: '0.65rem', marginLeft: '5px' }}>
                  {orders.filter((o) => o.status === 'PAID' || o.status === 'PREPARING').length}
                </span>
              )}
            </button>
            <button
              className={`role-btn ${activeRole === 'admin' ? 'active' : ''}`}
              onClick={() => setActiveRole('admin')}
              disabled={user?.role !== 'ADMIN'}
            >
              ⚙️ จัดการเมนู (Admin)
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="main-content">

        {/* CUSTOMER VIEW */}
        {activeRole === 'customer' && (
          <div className="fade-in">
            {/* Hero Section */}
            <div className="hero-banner">
              <div className="hero-text">
                <h2>ยินดีต้อนรับสู่ร้านกาแฟ Smart Cafe 🎉</h2>
                <p>คัดสรรเมล็ดกาแฟคุณภาพเยี่ยม ปรุงแต่งด้วยความตั้งใจ ส่งตรงความสดชื่นและเทคโนโลยีล้ำสมัยถึงคุณในทุกแก้ว</p>
              </div>
            </div>

            <div className="customer-layout">
              {/* Menu and Search Column */}
              <div className="menu-column">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
                  <div className="categories-container" style={{ margin: 0 }}>
                    {categories.map((cat) => (
                      <button
                        key={cat}
                        className={`category-pill ${activeCategory === cat ? 'active' : ''}`}
                        onClick={() => setActiveCategory(cat)}
                      >
                        {cat === 'ทั้งหมด' ? '🌟 ' : getCategoryEmoji(cat) + ' '} {cat}
                      </button>
                    ))}
                  </div>

                  <input
                    type="text"
                    placeholder="🔎 ค้นหาเมนูโปรดของคุณ..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    style={{
                      padding: '10px 16px',
                      borderRadius: '30px',
                      border: '1px solid var(--cafe-border)',
                      outline: 'none',
                      fontSize: '0.9rem',
                      width: '220px'
                    }}
                  />
                </div>

                <div className="menu-grid">
                  {filteredMenu.map((item) => (
                    <div key={item.id} className={`menu-card ${!item.isAvailable ? 'out-of-stock' : ''}`}>
                      {!item.isAvailable && (
                        <div className="out-of-stock-overlay">
                          <span className="out-of-stock-text">สินค้าหมดชั่วคราว</span>
                        </div>
                      )}
                      <div className="menu-card-image">
                        {getCategoryEmoji(item.category)}
                        <span className="menu-card-badge">{item.category}</span>
                      </div>
                      <div className="menu-card-content">
                        <h4 className="menu-card-title">{item.name}</h4>
                        <div className="menu-card-footer">
                          <span className="menu-card-price">{item.price} บาท</span>
                          <button
                            className="add-to-cart-btn"
                            disabled={!item.isAvailable}
                            onClick={() => handleOpenCustomize(item)}
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Shopping Cart Drawer Panel */}
              <div className="cart-sidebar">
                <h3 className="cart-title">
                  🛒 ตะกร้าสินค้าของคุณ
                  {cart.length > 0 && <span className="kanban-count" style={{ marginLeft: 'auto' }}>{cart.length}</span>}
                </h3>

                <div className="cart-items-list">
                  {cart.length === 0 ? (
                    <div className="cart-empty">
                      <span className="cart-empty-icon">☕</span>
                      <p>ตะกร้ายังว่างเปล่า<br/>เลือกกาแฟแก้วโปรดด้านซ้ายมือเพื่อเริ่มสั่งซื้อ!</p>
                    </div>
                  ) : (
                    cart.map((item) => (
                      <div key={item.id} className="cart-item">
                        <div className="cart-item-details">
                          <div className="cart-item-name">{item.name}</div>
                          <div className="cart-item-customs">{item.customization}</div>
                          <div className="cart-item-price-qty">
                            <span className="cart-item-qty">x {item.quantity}</span>
                            <span className="cart-item-price">{item.price * item.quantity} บาท</span>
                          </div>
                        </div>
                        <button className="remove-item-btn" onClick={() => handleRemoveFromCart(item.id)}>
                          🗑️
                        </button>
                      </div>
                    ))
                  )}
                </div>

                {cart.length > 0 && (
                  <div className="cart-summary">
                    <div className="summary-row">
                      <span>ยอดรวม (Subtotal)</span>
                      <span>{getSubtotal()} บาท</span>
                    </div>
                    <div className="summary-row">
                      <span>ภาษีมูลค่าเพิ่ม (VAT 7%)</span>
                      <span>{getVat()} บาท</span>
                    </div>
                    <div className="summary-row total">
                      <span>ยอดรวมทั้งสิ้น</span>
                      <span className="total-amount">{getGrandTotal()} บาท</span>
                    </div>

                    <button className="checkout-btn" onClick={handleCheckout}>
                      ⚡ สั่งซื้อและชำระเงิน
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* LIVE QUEUE & TRACKER SECTION */}
            <div className="dashboard-section">
              <h3 className="dashboard-title">
                📢 คิวดังสด ณ ตอนนี้ (Live Queue Monitor)
                <span className="live-badge">Live Updates</span>
                <span className="dashboard-subtitle">อัปเดตแบบเรียลไทม์จากบาริสต้า</span>
              </h3>

              {orders.filter((o) => o.status !== 'COMPLETED').length === 0 ? (
                <p style={{ textAlign: 'center', color: 'var(--cafe-text-light)', margin: '40px 0' }}>
                  📭 ยังไม่มีออเดอร์ในคิว ณ ขณะนี้ สั่งซื้อกาแฟเพื่อรับคิวได้เลย!
                </p>
              ) : (
                <div className="tracker-grid">
                  {orders
                    .filter((o) => o.status !== 'COMPLETED')
                    .map((order) => (
                      <div key={order.id} className="order-tracker-card">
                        <div className="tracker-header">
                          <span className="queue-num-badge">{order.queueNumber || 'รอดำเนินการ'}</span>
                          <span className="order-date">
                            {new Date(order.createdAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })} น.
                          </span>
                        </div>

                        <div className="tracker-items">
                          {order.orderItems?.map((oi) => (
                            <div key={oi.id} className="tracker-item-row">
                              <strong>• {oi.menuItem?.name}</strong> x{oi.quantity}
                              {oi.customization && <div style={{ fontSize: '0.75rem', color: 'var(--cafe-accent)', marginLeft: '10px' }}>({oi.customization})</div>}
                            </div>
                          ))}
                        </div>

                        {/* Status timeline */}
                        <div className={`status-timeline status-${order.status.toLowerCase()}`}>
                          <div className="timeline-node">
                            <div className="timeline-dot"></div>
                            <span className="timeline-label">สร้างแล้ว</span>
                          </div>
                          <div className="timeline-node">
                            <div className="timeline-dot"></div>
                            <span className="timeline-label">ชำระเงิน</span>
                          </div>
                          <div className="timeline-node">
                            <div className="timeline-dot"></div>
                            <span className="timeline-label">กำลังปรุง</span>
                          </div>
                          <div className="timeline-node">
                            <div className="timeline-dot"></div>
                            <span className="timeline-label">พร้อมรับ 🎉</span>
                          </div>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* BARISTA VIEW */}
        {activeRole === 'barista' && (
          <div className="fade-in">
            <div className="hero-banner" style={{ background: 'linear-gradient(135deg, #424242 0%, #212121 100%)', padding: '30px' }}>
              <div className="hero-text">
                <h2>บอร์ดงานบาริสต้า (Barista Workspace) ☕️</h2>
                <p>จัดการออเดอร์ของลูกค้าตามลำดับคิว อัปเดตสถานะการปรุงและพร้อมรับสินค้าเพื่อส่งข้อมูลสดถึงสมาร์ทโฟนของลูกค้าแบบเรียลไทม์</p>
              </div>
            </div>

            <div className="barista-grid">
              {/* PAID Column */}
              <div className="kanban-col">
                <div className="kanban-header">
                  <span>📥 ได้รับออเดอร์แล้ว (PAID)</span>
                  <span className="kanban-count">{orders.filter((o) => o.status === 'PAID').length}</span>
                </div>
                <div className="kanban-list">
                  {orders.filter((o) => o.status === 'PAID').length === 0 ? (
                    <p style={{ textAlign: 'center', color: 'var(--cafe-text-light)', margin: '40px 0', fontSize: '0.9rem' }}>ไม่มีคิวค้าง</p>
                  ) : (
                    orders
                      .filter((o) => o.status === 'PAID')
                      .map((order) => (
                        <div key={order.id} className="barista-order-card">
                          <div className="barista-card-top">
                            <span className="barista-queue-num">{order.queueNumber}</span>
                            <span className="elapsed-time">
                              {new Date(order.createdAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                          <div className="barista-item-details">
                            {order.orderItems?.map((oi) => (
                              <div key={oi.id} className="barista-item-row">
                                <strong>• {oi.menuItem?.name}</strong> x{oi.quantity}
                                {oi.customization && <div className="barista-customization">{oi.customization}</div>}
                              </div>
                            ))}
                          </div>
                          <button
                            className="barista-btn-action btn-start-prep"
                            onClick={() => handleUpdateOrderStatus(order.id, 'PREPARING')}
                          >
                            👨‍🍳 เริ่มชงเครื่องดื่ม
                          </button>
                        </div>
                      ))
                  )}
                </div>
              </div>

              {/* PREPARING Column */}
              <div className="kanban-col">
                <div className="kanban-header">
                  <span>☕ กำลังปรุงอาหาร/เครื่องดื่ม</span>
                  <span className="kanban-count">{orders.filter((o) => o.status === 'PREPARING').length}</span>
                </div>
                <div className="kanban-list">
                  {orders.filter((o) => o.status === 'PREPARING').length === 0 ? (
                    <p style={{ textAlign: 'center', color: 'var(--cafe-text-light)', margin: '40px 0', fontSize: '0.9rem' }}>ไม่มีเครื่องดื่มที่กำลังชง</p>
                  ) : (
                    orders
                      .filter((o) => o.status === 'PREPARING')
                      .map((order) => (
                        <div key={order.id} className="barista-order-card">
                          <div className="barista-card-top">
                            <span className="barista-queue-num">{order.queueNumber}</span>
                            <span className="elapsed-time">
                              {new Date(order.createdAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                          <div className="barista-item-details">
                            {order.orderItems?.map((oi) => (
                              <div key={oi.id} className="barista-item-row">
                                <strong>• {oi.menuItem?.name}</strong> x{oi.quantity}
                                {oi.customization && <div className="barista-customization">{oi.customization}</div>}
                              </div>
                            ))}
                          </div>
                          <button
                            className="barista-btn-action btn-mark-ready"
                            onClick={() => handleUpdateOrderStatus(order.id, 'READY')}
                          >
                            🔔 ชงเสร็จแล้ว (เรียกคิว)
                          </button>
                        </div>
                      ))
                  )}
                </div>
              </div>

              {/* READY Column */}
              <div className="kanban-col">
                <div className="kanban-header">
                  <span>🎉 พร้อมส่งมอบที่เคาน์เตอร์</span>
                  <span className="kanban-count">{orders.filter((o) => o.status === 'READY').length}</span>
                </div>
                <div className="kanban-list">
                  {orders.filter((o) => o.status === 'READY').length === 0 ? (
                    <p style={{ textAlign: 'center', color: 'var(--cafe-text-light)', margin: '40px 0', fontSize: '0.9rem' }}>ไม่มีเครื่องดื่มรอเสิร์ฟ</p>
                  ) : (
                    orders
                      .filter((o) => o.status === 'READY')
                      .map((order) => (
                        <div key={order.id} className="barista-order-card">
                          <div className="barista-card-top">
                            <span className="barista-queue-num">{order.queueNumber}</span>
                            <span className="elapsed-time">
                              {new Date(order.createdAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                          <div className="barista-item-details">
                            {order.orderItems?.map((oi) => (
                              <div key={oi.id} className="barista-item-row">
                                <strong>• {oi.menuItem?.name}</strong> x{oi.quantity}
                                {oi.customization && <div className="barista-customization">{oi.customization}</div>}
                              </div>
                            ))}
                          </div>
                          <button
                            className="barista-btn-action btn-complete-order"
                            onClick={() => handleUpdateOrderStatus(order.id, 'COMPLETED')}
                          >
                            ✅ ส่งมอบเสร็จสิ้น
                          </button>
                        </div>
                      ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ADMIN VIEW */}
        {activeRole === 'admin' && (
          <div className="admin-layout fade-in">
            {/* Create Menu Form */}
            <div className="admin-card">
              <h3>{editingMenuId ? '✏️ แก้ไขรายการเมนู' : '➕ เพิ่มรายการเมนูใหม่'}</h3>
              <form onSubmit={handleAddMenuItem}>
                <div className="admin-form-group">
                  <label>ชื่อเมนูอาหาร/เครื่องดื่ม</label>
                  <input
                    type="text"
                    className="admin-input"
                    placeholder="เช่น มัทฉะยูสุโซดา"
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    required
                  />
                </div>

                <div className="admin-form-group">
                  <label>ราคาขาย (บาท)</label>
                  <input
                    type="number"
                    step="0.5"
                    className="admin-input"
                    placeholder="เช่น 75"
                    value={adminPrice}
                    onChange={(e) => setAdminPrice(e.target.value)}
                    required
                  />
                </div>

                <div className="admin-form-group">
                  <label>หมวดหมู่</label>
                  <select
                    className="admin-input"
                    value={adminCategory}
                    onChange={(e) => setAdminCategory(e.target.value)}
                  >
                    <option value="กาแฟ">กาแฟ</option>
                    <option value="ชา">ชา</option>
                    <option value="เบเกอรี">เบเกอรี</option>
                    <option value="ของหวาน">ของหวาน</option>
                    <option value="อื่นๆ">อื่นๆ</option>
                  </select>
                </div>

                <div style={{ display: 'flex', gap: '10px' }}>
                  <button type="submit" className="admin-btn">
                    💾 {editingMenuId ? 'บันทึกการแก้ไข' : 'บันทึกและลงขาย'}
                  </button>
                  {editingMenuId && (
                    <button type="button" className="admin-btn" onClick={handleCancelEdit}>
                      ยกเลิก
                    </button>
                  )}
                </div>
              </form>
            </div>

            {/* Menu Items Table */}
            <div className="admin-card">
              <h3>📋 จัดการเมนูร้านกาแฟในระบบ ({menu.length} รายการ)</h3>
              <div className="admin-table-container">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>ลำดับ</th>
                      <th>ประเภท</th>
                      <th>ชื่อเมนู</th>
                      <th>ราคา</th>
                      <th>สถานะ</th>
                      <th>จัดการ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {menu.map((item, idx) => (
                      <tr key={item.id}>
                        <td>{idx + 1}</td>
                        <td>
                          <span className="badge-category">{item.category}</span>
                        </td>
                        <td>
                          <strong>{item.name}</strong>
                        </td>
                        <td style={{ fontWeight: '700', color: 'var(--cafe-accent)' }}>{item.price} บาท</td>
                        <td>
                          <button
                            type="button"
                            onClick={() => handleToggleAvailability(item)}
                            style={{
                              color: item.isAvailable ? 'var(--cafe-success)' : 'var(--cafe-danger)',
                              fontWeight: 'bold',
                              border: 'none',
                              background: 'transparent',
                              cursor: 'pointer'
                            }}
                          >
                            {item.isAvailable ? '🟢 ขายอยู่' : '🔴 หมด'}
                          </button>
                        </td>
                        <td style={{ display: 'flex', gap: '6px' }}>
                          <button type="button" className="admin-btn" onClick={() => handleEditMenuItem(item)}>
                            ✏️ แก้ไข
                          </button>
                          <button type="button" className="admin-btn" onClick={() => handleDeleteMenuItem(item)}>
                            🗑️ ลบ
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* FOOTER */}
      <footer style={{ backgroundColor: 'var(--cafe-primary-dark)', padding: '24px', color: '#ffffff', textAlign: 'center', fontSize: '0.85rem', marginTop: 'auto', borderTop: '4px solid var(--cafe-accent)' }}>
        <p>© 2026 Smart Cafe Co., Ltd. พัฒนาและออกแบบด้วยมาตรฐานเทคโนโลยีชั้นนำระดับสากล ☕️</p>
      </footer>

      {/* CUSTOMIZATION MODAL */}
      {selectedItem && (
        <div className="modal-overlay" onClick={() => setSelectedItem(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>แต่งเติมรสชาติกาแฟของคุณ 🍂</h3>
              <button className="close-modal-btn" onClick={() => setSelectedItem(null)}>
                ×
              </button>
            </div>

            <div className="modal-body">
              {/* Item Name Info */}
              <div style={{ display: 'flex', gap: '14px', marginBottom: '20px', backgroundColor: '#fdfbf7', padding: '12px', borderRadius: '10px', border: '1px solid var(--cafe-border)' }}>
                <span style={{ fontSize: '2.5rem' }}>{getCategoryEmoji(selectedItem.category)}</span>
                <div>
                  <h4 style={{ margin: '0 0 4px 0', color: 'var(--cafe-primary)', fontSize: '1.1rem' }}>{selectedItem.name}</h4>
                  <span style={{ fontSize: '0.85rem', color: 'var(--cafe-text-light)' }}>ราคาเริ่มต้น {selectedItem.price} บาท</span>
                </div>
              </div>

              {/* Temperature options for Coffee/Tea */}
              {(selectedItem.category === 'กาแฟ' || selectedItem.category === 'ชา') && (
                <div className="customization-section">
                  <span className="customization-label">รูปแบบเครื่องดื่ม (Temperature)</span>
                  <div className="options-grid">
                    {['ร้อน', 'เย็น', 'ปั่น'].map((temp) => (
                      <button
                        key={temp}
                        className={`option-pill-btn ${customTemp === temp ? 'selected' : ''}`}
                        onClick={() => setCustomTemp(temp)}
                      >
                        {temp === 'ร้อน' ? '🔥 ร้อน' : temp === 'เย็น' ? '❄️ เย็น' : '🥤 ปั่น (+10.-)'}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Sweetness Options */}
              {(selectedItem.category === 'กาแฟ' || selectedItem.category === 'ชา') && (
                <div className="customization-section">
                  <span className="customization-label">ระดับความหวาน (Sweetness Level)</span>
                  <div className="options-grid">
                    {['0%', '25%', '50%', '100%'].map((sweet) => (
                      <button
                        key={sweet}
                        className={`option-pill-btn ${customSweet === sweet ? 'selected' : ''}`}
                        onClick={() => setCustomSweet(sweet)}
                      >
                        {sweet === '0%' ? 'ไม่หวาน (0%)' : sweet === '25%' ? 'หวานน้อยมาก (25%)' : sweet === '50%' ? 'หวานน้อย (50%)' : 'ปกติ (100%)'}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Topping choices for Drinks */}
              {(selectedItem.category === 'กาแฟ' || selectedItem.category === 'ชา') && (
                <div className="customization-section">
                  <span className="customization-label">ท็อปปิ้งเพิ่มเติม (Add-ons)</span>
                  {toppingOptions.map((top) => {
                    const isSelected = customToppings.some((t) => t.name === top.name);
                    return (
                      <div
                        key={top.name}
                        className={`checkbox-option-item ${isSelected ? 'selected' : ''}`}
                        onClick={() => handleToggleTopping(top)}
                      >
                        <div className="checkbox-option-info">
                          <span>{isSelected ? '✅' : '➕'}</span>
                          <span>{top.name}</span>
                        </div>
                        <span className="checkbox-option-price">+{top.price}.-</span>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Custom notes */}
              <div className="customization-section">
                <span className="customization-label">ความต้องการเพิ่มเติมถึงบาริสต้า (Barista Note)</span>
                <textarea
                  className="notes-textarea"
                  placeholder="เช่น หวานธรรมชาติ, ขอวิปครีมเยอะๆ, อุ่นร้อนพิเศษ..."
                  value={customNotes}
                  onChange={(e) => setCustomNotes(e.target.value)}
                />
              </div>

              {/* Quantity selectors */}
              <div className="quantity-control">
                <button className="qty-btn" onClick={() => setCustomQty(Math.max(1, customQty - 1))}>
                  -
                </button>
                <span className="qty-val">{customQty}</span>
                <button className="qty-btn" onClick={() => setCustomQty(customQty + 1)}>
                  +
                </button>
              </div>
            </div>

            <div className="modal-footer">
              <div className="modal-total-section">
                <div className="modal-total-label">ราคารวมทั้งสิ้น</div>
                <div className="modal-total-val">{getSingleItemPrice() * customQty} บาท</div>
              </div>
              <button className="add-btn-large" onClick={handleAddToCart}>
                🛍️ เพิ่มลงตะกร้า
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SIMULATED QR PAYMENT MODAL */}
      {showPaymentModal && paymentOrder && (
        <div className="modal-overlay" onClick={() => setShowPaymentModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>📲 ชำระเงินปลายทางอัจฉริยะ</h3>
              <button className="close-modal-btn" onClick={() => setShowPaymentModal(false)}>
                ×
              </button>
            </div>

            <div className="modal-body qr-container">
              <p className="qr-instructions">
                สแกนคิวอาร์โค้ดด้านล่างนี้ด้วยแอปพลิเคชันธนาคารของคุณ เพื่อจำลองกระบวนการชำระเงินจริงในระบบ Smart Cafe
              </p>

              <img src={qrCodeUrl} alt="Simulated QR Code" className="qr-code-img" />

              <p className="qr-instructions" style={{ color: 'var(--cafe-text-light)', fontSize: '0.85rem' }}>
                ยอดชำระของออเดอร์หมายเลข #<strong>{paymentOrder.id}</strong> คือ
              </p>
              <h2 className="qr-amount">{paymentOrder.totalPrice} บาท</h2>

              <button className="confirm-pay-btn" onClick={handleConfirmPayment}>
                📱 ยืนยันการชำระเงินสำเร็จ (จำลองจากแอปธนาคาร)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
