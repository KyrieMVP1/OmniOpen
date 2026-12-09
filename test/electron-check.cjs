const electron = require('electron')
console.log('typeof electron:', typeof electron)
console.log('is string:', typeof electron === 'string')
console.log('keys:', typeof electron === 'object' ? Object.keys(electron).slice(0, 10) : electron)
