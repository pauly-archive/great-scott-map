'use strict';
const theme=document.getElementById('theme');
if(theme){try{theme.value=localStorage.getItem('great-scott-theme')||'system';}catch{}function applyTheme(){document.documentElement.dataset.theme=theme.value;try{localStorage.setItem('great-scott-theme',theme.value)}catch{}}theme.onchange=applyTheme;applyTheme();}
