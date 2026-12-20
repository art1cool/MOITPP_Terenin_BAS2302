import {
  test,
  expect,
  Page,
  Locator,
} from '@playwright/test';

function requiredEnv(
  name: 'STUDENT_NAME' | 'STUDENT_GROUP'
): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(
      `Не задана переменная окружения ${name}`
    );
  }

  return value;
}

const STUDENT_NAME = requiredEnv('STUDENT_NAME');
const STUDENT_GROUP = requiredEnv('STUDENT_GROUP');

const RECIPIENT = 'Иван Иванов';
const ADDRESS = 'г. Москва, ул. Тестовая, д. 10';

const CABLE_NAME = 'Кабель';
const CABLE_ID = 'p09';
const CABLE_PRICE = 400;

const PROMO = 'STUDENT10';

function fioInput(page: Page): Locator {
  return page
    .getByLabel(/фио/i)
    .or(page.getByPlaceholder(/фио/i))
    .first();
}

function groupInput(page: Page): Locator {
  return page
    .getByLabel(/групп/i)
    .or(page.getByPlaceholder(/групп/i))
    .first();
}

function loginButton(page: Page): Locator {
  return page
    .getByRole('button', { name: /войти|вход/i })
    .first();
}

function logoutButton(page: Page): Locator {
  return page
    .getByRole('button', { name: /выйти|выход/i })
    .or(page.getByRole('link', { name: /выйти|выход/i }))
    .first();
}

function searchInput(page: Page) {
  return page.getByRole('textbox', {
    name: 'Поиск по названию',
    exact: true,
  });
}

function categorySelect(page: Page) {
  return page.getByRole('combobox', {
    name: 'Категория',
    exact: true,
  });
}

function cartLink(page: Page) {
  return page.getByRole('link', {
    name: 'Корзина',
    exact: true,
  });
}

function ordersLink(page: Page) {
  return page.getByRole('link', {
    name: 'Мои заказы',
    exact: true,
  });
}

function cableProductLink(page: Page) {
  return page.getByRole('link', {
    name: 'Кабель',
    exact: true,
  });
}

function promoInput(page: Page): Locator {
  return page
    .getByLabel(/промокод|promo/i)
    .or(page.getByPlaceholder(/промокод|promo/i))
    .first();
}

function cableCartRow(page: Page): Locator {
  return page
    .locator(
      'tr, [data-testid="cart-item"], .cart-item, li'
    )
    .filter({ hasText: CABLE_NAME })
    .first();
}

function cableQuantityInput(page: Page) {
  return page
    .getByLabel(/количество/i)
    .or(page.locator('input[type="number"]'))
    .first();
}


async function loginThroughForm(page: Page) {
  await page.goto('/');

  await expect(fioInput(page)).toBeVisible();
  await fioInput(page).fill(STUDENT_NAME);

  await expect(groupInput(page)).toBeVisible();
  await groupInput(page).fill(STUDENT_GROUP);

  await loginButton(page).click();

  /* Проверяем именно наблюдаемый результат в интерфейсе. */
  await expect(
    page.getByText(STUDENT_NAME, { exact: false }).first()
  ).toBeVisible();

  await expect(
    page.getByText(STUDENT_GROUP, { exact: false }).first()
  ).toBeVisible();
}

async function logout(page: Page) {
  await logoutButton(page).click();

  await expect(fioInput(page)).toBeVisible();
  await expect(groupInput(page)).toBeVisible();
}

async function readBearerToken(page: Page): Promise<string> {
  const rawSession = await page.evaluate(() => {
    return localStorage.getItem('mtuci-shop-session');
  });

  if (!rawSession) {
    throw new Error(
      'В localStorage не найден mtuci-shop-session. ' +
      'Проверь, что пользователь действительно вошёл в систему.'
    );
  }

  let session: any;

  try {
    session = JSON.parse(rawSession);
  } catch {
    return rawSession.replace(/^Bearer\s+/i, '');
  }


  const token =
    session.token ??
    session.accessToken ??
    session.access_token ??
    session.bearerToken;

  if (!token) {
    throw new Error(
      'mtuci-shop-session найден, но внутри не найдено поле token. '
    );
  }

  return String(token).replace(/^Bearer\s+/i, '');
}

async function resetWorkspace(page: Page) {
  const token = await readBearerToken(page);

  const response = await page.request.post(
    'https://testing.mtuci.tech/api/v1/workspace/reset',
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },

      data: {
        confirm: true,
      },
    }
  );

  console.log('RESET STATUS:', response.status());

  expect(
    response.ok(),
    `Reset вернул HTTP ${response.status()}`
  ).toBeTruthy();

  await page.reload();
}

test.beforeEach(async ({ page }) => {
  await loginThroughForm(page);

  await resetWorkspace(page);

  await logout(page);
});


async function applyCatalogFilters(
  page: Page,
  search: string,
  category: string
) {
  await searchInput(page).fill(search);

  await categorySelect(page).selectOption({
    label: category,
  });

  const filterButton = page.getByRole('button', {
    name: /найти|поиск|применить/i,
  });

  if (await filterButton.first().isVisible()) {
    await filterButton.first().click();
  }
}

async function addOneCable(page: Page) {
  await searchInput(page).fill(CABLE_NAME);

  const cable = cableProductLink(page).first();

  await expect(cable).toBeVisible();

  await cable.click();

  const addButton = page.getByRole('button', {
    name: /добав.*корзин|в корзину/i,
  });

  await expect(addButton.first()).toBeVisible();
  await addButton.first().click();
}

async function openCart(page: Page) {
  await cartLink(page).click();

  await expect(cableCartRow(page)).toBeVisible();
}

type CartResponse = {
  items: Array<{
    product_id: string;
    name: string;
    price: number;
    quantity: number;
    line_total: number;
  }>;
  promo_code: string;
  subtotal: number;
  discount: number;
  delivery: number;
  total: number;
};

async function setCableQuantity(
  page: Page,
  quantity: number
): Promise<CartResponse> {
  const input = cableQuantityInput(page);

  await expect(input).toBeVisible();
  await input.fill(String(quantity));

  const updateButton = page.getByRole('button', {
    name: 'Обновить',
    exact: true,
  });

  const responsePromise = page.waitForResponse(response =>
    response.request().method() === 'PATCH' &&
    response.url().includes(
      `/api/v1/cart/items/${CABLE_ID}`
    )
  );

  await updateButton.click();

  const response = await responsePromise;

  expect(
    response.status(),
    `PATCH количества вернул ${response.status()}`
  ).toBe(200);

  const cart = await response.json() as CartResponse;

  const cable = cart.items.find(
    item => item.product_id === CABLE_ID
  );

  expect(cable).toBeDefined();
  expect(cable!.quantity).toBe(quantity);

  await page.reload();

  await expect(
    cableQuantityInput(page)
  ).toHaveValue(String(quantity));

  return cart;
}

async function applyPromo(
  page: Page
): Promise<CartResponse> {
  const input = promoInput(page);

  await expect(input).toBeVisible();
  await input.fill(PROMO);

  const responsePromise = page.waitForResponse(response =>
    response.request().method() === 'POST' &&
    response.url().endsWith('/api/v1/cart/promo')
  );

  await page.getByRole('button', {
    name: 'Применить',
    exact: true,
  }).click();

  const response = await responsePromise;

  expect(
    response.status(),
    `Применение промокода вернуло HTTP ${response.status()}`
  ).toBe(200);

  const responseCart =
    await response.json() as CartResponse;

  expect(responseCart.promo_code).toBe(PROMO);

  const savedCart = await getCartViaApi(page);

  expect(savedCart.promo_code).toBe(PROMO);

  await page.reload();

  return savedCart;
}

async function getCartViaApi(
  page: Page
): Promise<CartResponse> {
  const token = await readBearerToken(page);

  const response = await page.request.get(
    'https://testing.mtuci.tech/api/v1/cart',
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    }
  );

  expect(
    response.status(),
    `GET корзины вернул HTTP ${response.status()}`
  ).toBe(200);

  const cart =
    await response.json() as CartResponse;

  return cart;
}

/*
 * Делает RegExp, который понимает:
 *
 * 2000
 * 2 000
 * 2000,00
 * 2 000,00 ₽
 */
function moneyPattern(rubles: number): RegExp {
  const fixed = rubles.toFixed(2);
  const [whole, cents] = fixed.split('.');

  const reversed = whole.split('').reverse();

  let pattern = '';

  for (let i = 0; i < reversed.length; i++) {
    if (i > 0 && i % 3 === 0) {
      pattern = '\\s*' + pattern;
    }

    pattern = reversed[i] + pattern;
  }

  return new RegExp(
    `${pattern}(?:[,.]${cents})?\\s*₽?`
  );
}

async function expectMoneyRow(
  page: Page,
  label: RegExp,
  rubles: number
) {
  const labelLocator = page.getByText(label).first();

  await expect(labelLocator).toBeVisible();

  const row = labelLocator.locator('xpath=..');

  await expect(row).toContainText(
    moneyPattern(rubles)
  );
}

async function expectCartCalculation(
  page: Page,
  expected: {
    subtotal: number;
    discount: number;
    delivery: number;
    total: number;
  }
) {
  await expectMoneyRow(
    page,
    /^(Сумма товаров|Товары|Подытог)$/i,
    expected.subtotal
  );

  await expectMoneyRow(
    page,
    /^Скидка$/i,
    expected.discount
  );

  await expectMoneyRow(
    page,
    /^Доставка$/i,
    expected.delivery
  );

  await expectMoneyRow(
    page,
    /^Итого$/i,
    expected.total
  );
}


type CreatedOrder = {
  id: string;
  created_at: string;
  recipient: string;
  address: string;
  items: Array<{
    product_id: string;
    name: string;
    price: number;
    quantity: number;
    line_total: number;
  }>;
  subtotal: number;
  discount: number;
  delivery: number;
  total: number;
};

async function checkoutCurrentCart(
  page: Page
): Promise<CreatedOrder> {

  const recipientInput = page.getByRole('textbox', {
    name: 'Имя получателя',
    exact: true,
  });

  const addressInput = page.getByRole('textbox', {
    name: 'Адрес доставки',
    exact: true,
  });

  const submitButton = page.getByRole('button', {
    name: 'Оформить заказ',
    exact: true,
  });

  await expect(recipientInput).toBeVisible();
  await expect(addressInput).toBeVisible();
  await expect(submitButton).toBeVisible();

  await recipientInput.fill(RECIPIENT);
  await addressInput.fill(ADDRESS);

  const responsePromise = page.waitForResponse(response =>
    response.request().method() === 'POST' &&
    response.url().endsWith('/api/v1/orders')
  );

  await submitButton.click();

  const response = await responsePromise;

  expect(
    response.status(),
    `Создание заказа вернуло HTTP ${response.status()}`
  ).toBe(201);

  const order =
    await response.json() as CreatedOrder;

  expect(order.id).toBeTruthy();

  await page.waitForURL(
    new RegExp(`/orders/${order.id}/?$`, 'i')
  );

  await expect(
    page.getByRole('heading', {
      name: /Заказ №/i,
    })
  ).toBeVisible();

  return order;
}

async function expectOrderCable(
  page: Page,
  order: CreatedOrder,
  expected: {
    quantity: number;
    subtotal: number;
    discount: number;
    delivery: number;
    total: number;
  }
) {
  expect(order.items).toHaveLength(1);

  const cable = order.items[0];

  expect(cable.product_id).toBe(CABLE_ID);
  expect(cable.name).toBe(CABLE_NAME);
  expect(cable.price).toBe(CABLE_PRICE * 100);
  expect(cable.quantity).toBe(expected.quantity);
  expect(cable.line_total)
    .toBe(CABLE_PRICE * 100 * expected.quantity);

  expect(order.subtotal).toBe(expected.subtotal * 100);
  expect(order.discount).toBe(expected.discount * 100);
  expect(order.delivery).toBe(expected.delivery * 100);
  expect(order.total).toBe(expected.total * 100);

  const main = page.getByRole('main');

  await expect(
    main.getByText('Кабель', { exact: true })
  ).toBeVisible();

  await expect(main).toContainText(
    moneyPattern(expected.total)
  );
}


test(
  'TC-01 Вход и выход отображают ФИО и группу',
  async ({ page }) => {
    await loginThroughForm(page);

    await expect(
      page.getByText(
        STUDENT_NAME,
        { exact: false }
      ).first()
    ).toBeVisible();

    await expect(
      page.getByText(
        STUDENT_GROUP,
        { exact: false }
      ).first()
    ).toBeVisible();

    await logout(page);

    await expect(
      fioInput(page)
    ).toBeVisible();

    await expect(
      groupInput(page)
    ).toBeVisible();
  }
);

test(
  'TC-02 Поиск Кабель различает Электронику и Аксессуары',
  async ({ page }) => {
    await loginThroughForm(page);

    await applyCatalogFilters(
      page,
      CABLE_NAME,
      'Электроника'
    );

    const electronicsCable =
      cableProductLink(page);

    await expect(
      electronicsCable
    ).toHaveCount(2);

    await expect(
      electronicsCable.first()
    ).toHaveAttribute(
      'href',
      new RegExp(CABLE_ID, 'i')
    );

    await categorySelect(page).selectOption({
      label: 'Аксессуары',
    });

    await expect(
      cableProductLink(page)
    ).toHaveCount(0);
  }
);

test(
  'TC-03 STUDENT10 пересчитывается при изменении 5 кабелей на 4',
  async ({ page }) => {
    await test.step(
      'Подготовить корзину с одним кабелем',
      async () => {
        await loginThroughForm(page);
        await addOneCable(page);
        await openCart(page);
      }
    );

    await test.step(
      'Установить 5 кабелей и зафиксировать состояние до промокода',
      async () => {
        const cart = await setCableQuantity(page, 5);

        const cable = cart.items.find(
          item => item.product_id === CABLE_ID
        );

        expect(cable).toBeDefined();
        expect(cable!.quantity).toBe(5);

        console.log(
          'TC-03 | до промокода | ' +
          `quantity=${cable!.quantity} | ` +
          `discount=${cart.discount}`
        );

        expect(cart.subtotal).toBe(200000);
        expect(cart.discount).toBe(0);
        expect(cart.delivery).toBe(30000);
        expect(cart.total).toBe(230000);

        await expectCartCalculation(page, {
          subtotal: 2000,
          discount: 0,
          delivery: 300,
          total: 2300,
        });
      }
    );

    await test.step(
      'Применить STUDENT10 к пяти кабелям',
      async () => {
        const cart = await applyPromo(page);

        const cable = cart.items.find(
          item => item.product_id === CABLE_ID
        );

        expect(cable).toBeDefined();
        expect(cable!.quantity).toBe(5);

        console.log(
          'TC-03 | после STUDENT10 | ' +
          `quantity=${cable!.quantity} | ` +
          `discount=${cart.discount}`
        );

        expect(cart.subtotal).toBe(200000);
        expect(cart.delivery).toBe(30000);

        /*
         * soft-проверки фиксируют дефект, но разрешают тесту
         * продолжить работу и проверить изменение с 5 до 4.
         */
        expect.soft(
          cart.discount,
          'Для пяти кабелей STUDENT10 должен дать скидку 200 ₽'
        ).toBe(20000);

        expect.soft(
          cart.total,
          'Итог для пяти кабелей со STUDENT10 должен быть 2100 ₽'
        ).toBe(210000);

        const discountRow = page
          .getByText(/^Скидка$/i)
          .first()
          .locator('xpath=..');

        const totalRow = page
          .getByText(/^Итого$/i)
          .first()
          .locator('xpath=..');

        await expect.soft(
          discountRow,
          'В интерфейсе должна отображаться скидка 200 ₽'
        ).toContainText(
          moneyPattern(200)
        );

        await expect.soft(
          totalRow,
          'В интерфейсе должен отображаться итог 2100 ₽'
        ).toContainText(
          moneyPattern(2100)
        );
      }
    );

    await test.step(
      'Изменить количество с пяти кабелей на четыре',
      async () => {

        const cart = await setCableQuantity(page, 4);

        const cable = cart.items.find(
          item => item.product_id === CABLE_ID
        );

        expect(cable).toBeDefined();

        console.log(
          'TC-03 | после изменения количества | ' +
          `quantity=${cable!.quantity} | ` +
          `discount=${cart.discount}`
        );

        expect(cable!.quantity).toBe(4);
        expect(cart.subtotal).toBe(160000);
        expect(cart.discount).toBe(0);
        expect(cart.delivery).toBe(30000);
        expect(cart.total).toBe(190000);

        await expectCartCalculation(page, {
          subtotal: 1600,
          discount: 0,
          delivery: 300,
          total: 1900,
        });
      }
    );

    await test.step(
      'Проверить сохранение количества после перезагрузки',
      async () => {
        await page.reload();

        await expect(
          cableQuantityInput(page)
        ).toHaveValue('4');

        await expectCartCalculation(page, {
          subtotal: 1600,
          discount: 0,
          delivery: 300,
          total: 1900,
        });
      }
    );
  }
);

test(
  'TC-04 Пустое количество не изменяет сохранённую корзину',
  async ({ page }) => {
    await loginThroughForm(page);

    await addOneCable(page);

    await openCart(page);

    await setCableQuantity(page, 4);

    await expectCartCalculation(page, {
      subtotal: 1600,
      discount: 0,
      delivery: 300,
      total: 1900,
    });

    const input = cableQuantityInput(page);

    await input.clear();

    const formRejectsEmpty =
      await input.evaluate(
        (element) =>
          !(element as HTMLInputElement)
            .checkValidity()
      );

    const updateRequests: string[] = [];

    page.on('request', (req) => {
      if (
        req.method() === 'PATCH' &&
        req.url().includes('/cart/items/')
      ) {
        updateRequests.push(req.url());
      }
    });

    const row = cableCartRow(page);

    const updateButton = row
      .getByRole(
        'button',
        { name: /обнов/i }
      )
      .or(
        page.getByRole(
          'button',
          { name: /обнов/i }
        )
      )
      .first();

    await updateButton.click();

    await page.reload();

    await expect(
      cableQuantityInput(page)
    ).toHaveValue('4');

    await expectCartCalculation(page, {
      subtotal: 1600,
      discount: 0,
      delivery: 300,
      total: 1900,
    });

    console.log(
      'Пустое количество отклоняется формой:',
      formRejectsEmpty
    );

    console.log(
      'Количество PATCH-запросов:',
      updateRequests.length
    );

    await ordersLink(page).click();

    const orderLinks = page.locator(
      'a[href*="/orders/"]'
    );

    await expect(orderLinks).toHaveCount(0);
  }
);

test(
    'TC-05 Оформление четырёх кабелей без промокода',
    async ({ page }) => {
  await loginThroughForm(page);

  await addOneCable(page);
  await openCart(page);

  await setCableQuantity(page, 4);

  await expectCartCalculation(page, {
    subtotal: 1600,
    discount: 0,
    delivery: 300,
    total: 1900,
  });

  const order = await checkoutCurrentCart(page);

  await expectOrderCable(page, order, {
    quantity: 4,
    subtotal: 1600,
    discount: 0,
    delivery: 300,
    total: 1900,
  });

  await cartLink(page).click();

  await expect(
    page.getByText('Кабель', { exact: true })
  ).toHaveCount(0);
});

test(
    'TC-06 Заказы на 4 и 5 кабелей имеют разные ID и разные скидки',
    async ({ page }) => {
  await loginThroughForm(page);

  // Первый заказ
  await addOneCable(page);
  await openCart(page);
  await setCableQuantity(page, 4);

  const firstOrder = await checkoutCurrentCart(page);

  expect(firstOrder.discount).toBe(0);
  expect(firstOrder.total).toBe(190000);

  const firstOrderId = firstOrder.id;

  // Второй заказ
  await page.getByRole('link', {
    name: 'Каталог',
    exact: true,
  }).click();

  await addOneCable(page);
  await openCart(page);

  await setCableQuantity(page, 5);
  await applyPromo(page);

  await expectCartCalculation(page, {
    subtotal: 2000,
    discount: 200,
    delivery: 300,
    total: 2100,
  });

  const secondOrder = await checkoutCurrentCart(page);

  expect(secondOrder.discount).toBe(20000);
  expect(secondOrder.total).toBe(210000);

  expect(secondOrder.id).not.toBe(firstOrderId);

  // Проверяем первый заказ повторно
  await page.goto(`/orders/${firstOrderId}`);

  await expect(
    page.getByText('Кабель', { exact: true })
  ).toBeVisible();

  const token = await readBearerToken(page);

  const response = await page.request.get(
    `https://testing.mtuci.tech/api/v1/orders/${firstOrderId}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  expect(response.status()).toBe(200);

  const firstOrderAgain =
    await response.json() as CreatedOrder;

  expect(firstOrderAgain.id).toBe(firstOrderId);
  expect(firstOrderAgain.items[0].quantity).toBe(4);
  expect(firstOrderAgain.discount).toBe(0);
  expect(firstOrderAgain.total).toBe(190000);
});