import asyncio
import json
import urllib.request

import websockets


async def main():
    targets = json.load(urllib.request.urlopen('http://127.0.0.1:9333/json/list'))
    page = [t for t in targets if t.get('type') == 'page'][0]
    counter = {'id': 0}

    async with websockets.connect(page['webSocketDebuggerUrl'], max_size=None) as ws:
        async def cmd(method, params=None):
            counter['id'] += 1
            mid = counter['id']
            await ws.send(json.dumps({'id': mid, 'method': method, 'params': params or {}}))
            while True:
                msg = json.loads(await ws.recv())
                if msg.get('id') == mid:
                    return msg

        async def ev(expr):
            r = await cmd('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True})
            res = r.get('result', {})
            if res.get('exceptionDetails'):
                return {'EXCEPTION': str(res['exceptionDetails'].get('exception'))[:300]}
            return res.get('result', {}).get('value')

        await cmd('Runtime.enable')
        await ev("""(() => {
          window.__cc = null;
          const proto = CircuitCanvas.prototype;
          if (!proto.__wrapped) {
            const orig = proto.addComponent;
            proto.addComponent = function (...a) { window.__cc = this; return orig.apply(this, a); };
            proto.__wrapped = true;
          }
          return 'ok';
        })()""")

        async def add_and_drag(tag):
            await ev("document.querySelector('.lib-btn[data-type=\"R\"]').click()")
            await asyncio.sleep(0.25)
            state = await ev("""(() => {
              const cc = window.__cc, r = document.getElementById('circuit-canvas').getBoundingClientRect();
              const c = cc.components[cc.components.length - 1];
              return {cx: c.cx, cy: c.cy, scale: cc.scale, pan: [cc.pan.x, cc.pan.y], rect: [r.left, r.top]};
            })()""")
            sx = state['rect'][0] + state['cx'] * state['scale'] + state['pan'][0]
            sy = state['rect'][1] + state['cy'] * state['scale'] + state['pan'][1]
            await cmd('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': sx, 'y': sy, 'button': 'left', 'buttons': 1, 'clickCount': 1})
            for i in range(1, 6):
                await cmd('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': sx + i * 18, 'y': sy + i * 12, 'button': 'left', 'buttons': 1})
                await asyncio.sleep(0.03)
            await cmd('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': sx + 90, 'y': sy + 60, 'button': 'left', 'buttons': 0, 'clickCount': 1})
            await asyncio.sleep(0.25)
            after = await ev("""(() => { const cc = window.__cc;
                const c = cc.components[cc.components.length - 1];
                return {cx: c.cx, cy: c.cy, modes: [cc.nodeSelectMode, cc.resSelectMode, cc.theoremSelectMode]}; })()""")
            moved = after['cx'] != state['cx'] or after['cy'] != state['cy']
            print('%-20s moved=%-5s before=(%s,%s) after=(%s,%s) modes=%s' % (
                tag, moved, state['cx'], state['cy'], after['cx'], after['cy'], after['modes']))

        await add_and_drag('fresh drag')
        await ev("window.__cc.setResSelectMode(true)")
        await add_and_drag('equiv-mode drag')
        cleared = await ev("(() => { const cc = window.__cc; cc.clear(); return [cc.nodeSelectMode, cc.resSelectMode, cc.theoremSelectMode]; })()")
        print('modes after clear():', cleared)
        await add_and_drag('after-clear drag')


asyncio.run(main())